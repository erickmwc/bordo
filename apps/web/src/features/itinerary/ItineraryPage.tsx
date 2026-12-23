import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  BedDouble,
  Calendar as CalendarIcon,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudRain,
  Compass,
  Eraser,
  Lightbulb,
  List,
  MoreVertical,
  Plane,
  Plus,
  Redo2,
  RotateCcw,
  Route,
  StickyNote,
  Trash2,
  Umbrella,
  Undo2,
  Wand2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  evaluateTripHealth,
  findDestinationForDate,
  formatDistance,
  formatShortDate,
  formatWeekdayShort,
  getDayColorHex,
  getLodgingNights,
  estimateDayLoad,
  getDayBudgetMinutes,
  getTripDates,
  haversineKm,
  optimizeDayOrder,
  compareOrderKeys,
  orderKeyBetween,
  orderKeysBetween,
  sortByOrderKey,
  type DayOptimizationResult,
  type ItineraryItem,
  type Place,
} from '@bordo/core';
import { EmptyState } from '@/components/signature/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { db } from '@/db/database';
import {
  batchUpdateRecords,
  createRecord,
  undoManager,
  updateRecord,
} from '@/db/mutations';
import { deleteWithFeedback } from '@/components/feedback/feedback';
import { cn } from '@/lib/utils';
import { useToday } from '@/lib/useToday';
import { TripMap } from '@/map/TripMap';
import { useTripWeather } from '@/weather/useTripWeather';
import { DayWeatherLine } from '@/weather/WeatherViews';
import { AddItemModal } from './AddItemModal';
import { AutoPlanModal } from './AutoPlanModal';
import { buildDaySlot, formatDayTotal, toPlannerStop } from './dayLoad';
import { SortableItineraryItemCard, TravelConnector } from './ItineraryItemCard';
import { ItemDetailDrawer } from './ItemDetailDrawer';
import { OptimizeDayModal } from './OptimizeDayModal';
import { RainyDayModal } from './RainyDayModal';
import { rainyPlanBKey, revertRainyPlanB } from './rainyPlanStore';
import { DayTimelineView, TripCalendarView } from './TimelineAndCalendarViews';
import { TripRibbon } from './TripRibbon';
import { TripShellLayout } from './TripShellLayout';
import { useDraggableSheet } from './useDraggableSheet';

type ViewMode = 'list' | 'timeline' | 'calendar';

function IdeaBankDropZone({
  expanded,
  onToggle,
  count,
  children,
}: {
  expanded: boolean;
  onToggle: () => void;
  count: number;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({
    id: 'ideas-drop',
    data: { type: 'ideas', date: null },
  });

  return (
    <section
      ref={setNodeRef}
      data-testid="idea-bank-section"
      className={cn(
        'rounded-2xl border bg-surface-muted/50 transition-colors',
        isOver ? 'border-terracotta bg-terracotta/10 ring-2 ring-terracotta/30' : 'border-line',
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        data-testid="idea-bank-toggle"
        className="flex min-h-11 w-full items-center justify-between gap-2 px-3.5 py-2 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <Lightbulb className="h-4 w-4 text-amber" />
          <span className="font-serif text-sm font-semibold text-ink">
            {t('itinerary.ideaBank')}
          </span>
          <Badge className="tabular-nums text-[10px] py-0">{count}</Badge>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-ink-muted" />
        ) : (
          <ChevronDown className="h-4 w-4 text-ink-muted" />
        )}
      </button>

      {expanded && <div className="px-3 pb-3 pt-1 space-y-2">{children}</div>}
    </section>
  );
}

export function ItineraryPage() {
  const { tripId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();

  // Leituras 100% locais (Dexie useLiveQuery)
  const profile = useLiveQuery(() => db.users.get('local-primary-profile'));
  const trip = useLiveQuery(() => db.trips.get(tripId), [tripId]);
  const destinations = useLiveQuery(
    () =>
      db.destinations
        .where('tripId')
        .equals(tripId)
        .filter((d) => !d.deletedAt)
        .toArray(),
    [tripId],
  );
  const items = useLiveQuery(
    () =>
      db.itinerary_items
        .where('tripId')
        .equals(tripId)
        .filter((i) => !i.deletedAt)
        .toArray(),
    [tripId],
  );
  const reservations = useLiveQuery(
    () =>
      db.reservations
        .where('tripId')
        .equals(tripId)
        .filter((r) => !r.deletedAt)
        .toArray(),
    [tripId],
  );
  const checklistItems = useLiveQuery(
    () =>
      db.checklist_items
        .where('tripId')
        .equals(tripId)
        .filter((c) => !c.deletedAt)
        .toArray(),
    [tripId],
  );
  const dayNotes = useLiveQuery(
    () =>
      db.day_notes
        .where('tripId')
        .equals(tripId)
        .filter((n) => !n.deletedAt)
        .toArray(),
    [tripId],
  );
  const allPlaces = useLiveQuery(() => db.places.filter((p) => !p.deletedAt).toArray());

  const tripDates = useMemo(
    () => (trip ? getTripDates(trip.startDate, trip.endDate) : []),
    [trip],
  );

  const paramDate = searchParams.get('date');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  // `?ideas=1`: veio do Descobrir para ver o que acabou de guardar
  const [ideaBankOpen, setIdeaBankOpen] = useState(() => searchParams.get('ideas') === '1');

  // Detectar layout desktop (>= 1024px) para nunca montar 2 árvores dnd-kit duplicadas
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true,
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsDesktop(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Coluna esquerda redimensionável no desktop (padrão 420 px)
  const [sidebarWidth, setSidebarWidth] = useState(420);
  const resizingRef = useRef(false);

  // Painel deslizante mobile (3 alturas)
  const sheetVisible = !isDesktop && viewMode !== 'calendar' && Boolean(trip);
  const sheet = useDraggableSheet(sheetVisible);

  // "Já fiz" aparece do primeiro dia da viagem em diante
  const today = useToday();
  const tripStarted = Boolean(trip && today >= trip.startDate);
  const weather = useTripWeather(trip, destinations);

  // Modais e ações
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalTab, setAddModalTab] = useState<'search' | 'link' | 'free'>('search');
  const [addModalCoords, setAddModalCoords] = useState<{ lat: number; lng: number } | null>(null);

  const [optimizeOpen, setOptimizeOpen] = useState(false);
  const [optimizeResult, setOptimizeResult] = useState<DayOptimizationResult | null>(null);
  const [autoPlanOpen, setAutoPlanOpen] = useState(false);
  const [rainyDayOpen, setRainyDayOpen] = useState(false);
  const [revertingRainy, setRevertingRainy] = useState(false);

  const activeRainyPlanBRow = useLiveQuery(
    async () =>
      tripId && selectedDate
        ? db.sync_meta.get(rainyPlanBKey(tripId, selectedDate))
        : undefined,
    [tripId, selectedDate],
  );
  const hasActiveRainyPlanB = Boolean(activeRainyPlanBRow?.value);

  // Nota do dia
  const [editingNote, setEditingNote] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteText, setNoteText] = useState('');

  // Seleção múltipla
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(new Set());
  const [batchTargetDate, setBatchTargetDate] = useState<string>('');

  // Undo / Redo reativo
  const [undoVersion, setUndoVersion] = useState(0);
  useEffect(() => undoManager.subscribe(() => setUndoVersion((v) => v + 1)), []);
  const canUndo = useMemo(() => undoManager.canUndo(), [undoVersion]);
  const canRedo = useMemo(() => undoManager.canRedo(), [undoVersion]);

  // Drag overlay
  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  // Inicializar data selecionada
  useEffect(() => {
    if (tripDates.length === 0) return;
    if (paramDate && tripDates.includes(paramDate)) {
      setSelectedDate(paramDate);
      return;
    }
    if (!selectedDate || !tripDates.includes(selectedDate)) {
      // Escolher primeiro dia que tem itens ou dia 1
      const firstDateWithItems = tripDates.find((d) =>
        (items ?? []).some((it) => it.date === d),
      );
      setSelectedDate(firstDateWithItems ?? tripDates[0]!);
    }
  }, [tripDates, paramDate, selectedDate, items]);

  const selectDateAndSyncUrl = useCallback(
    (date: string) => {
      setSelectedDate(date);
      setSearchParams({ date }, { replace: true });
      setEditingNote(false);
    },
    [setSearchParams],
  );

  // Mapas auxiliares
  const placesMap = useMemo(() => {
    const m = new Map<string, Place>();
    for (const p of allPlaces ?? []) m.set(p.id, p);
    return m;
  }, [allPlaces]);

  const sortedDestinations = useMemo(
    () =>
      [...(destinations ?? [])].sort(
        (a, b) => a.arrivalDate.localeCompare(b.arrivalDate) || compareOrderKeys(a.orderKey, b.orderKey),
      ),
    [destinations],
  );

  const itemsById = useMemo(() => {
    const m = new Map<string, ItineraryItem>();
    for (const it of items ?? []) m.set(it.id, it);
    return m;
  }, [items]);

  const itemsByDate = useMemo(() => {
    const m = new Map<string, ItineraryItem[]>();
    for (const it of items ?? []) {
      const key = it.date ?? '__ideas__';
      const arr = m.get(key) ?? [];
      arr.push(it);
      m.set(key, arr);
    }
    for (const [k, arr] of m.entries()) {
      m.set(k, sortByOrderKey(arr));
    }
    return m;
  }, [items]);

  const ideaItems = itemsByDate.get('__ideas__') ?? [];
  const dayItems = useMemo(() => itemsByDate.get(selectedDate) ?? [], [itemsByDate, selectedDate]);
  const selectedDayIndex = Math.max(0, tripDates.indexOf(selectedDate));
  const selectedDayColor = getDayColorHex(selectedDayIndex, trip?.colorSeed ?? 0);

  // Saúde da viagem (para pontos de alerta na Fita e badge da navegação)
  const health = useMemo(() => {
    if (!trip) return null;
    return evaluateTripHealth({
      trip,
      destinations: sortedDestinations,
      reservations: reservations ?? [],
      itineraryItems: items ?? [],
      checklistItems: checklistItems ?? [],
    });
  }, [trip, sortedDestinations, reservations, items, checklistItems]);

  const lodgings = useMemo(
    () => (reservations ?? []).filter((r) => r.type === 'lodging'),
    [reservations],
  );

  const lodgingNightsSet = useMemo(() => {
    const s = new Set<string>();
    for (const l of lodgings) {
      for (const n of getLodgingNights(l)) s.add(n);
    }
    return s;
  }, [lodgings]);

  const tonightLodging = useMemo(
    () => lodgings.find((l) => getLodgingNights(l).includes(selectedDate)) ?? null,
    [lodgings, selectedDate],
  );

  const dayTransports = useMemo(
    () =>
      (reservations ?? []).filter(
        (r) =>
          (r.type === 'flight' || r.type === 'train' || r.type === 'bus' || r.type === 'car') &&
          (r.startAt.slice(0, 10) === selectedDate || r.endAt.slice(0, 10) === selectedDate),
      ),
    [reservations, selectedDate],
  );

  const activeDestination = useMemo(
    () => (selectedDate ? findDestinationForDate(selectedDate, sortedDestinations) : null),
    [selectedDate, sortedDestinations],
  );

  const activeDayNote = useMemo(
    () => (dayNotes ?? []).find((n) => n.date === selectedDate) ?? null,
    [dayNotes, selectedDate],
  );

  // Mesma conta da prévia do Autoplanejar: visitas + deslocamentos + folgas
  const dayLoad = useMemo(() => {
    if (dayItems.length === 0) return null;
    const pace = trip?.pace ?? 'balanced';
    const slot = buildDaySlot(selectedDate, activeDestination, reservations ?? []);
    const stops = dayItems.map((it) =>
      toPlannerStop(it, it.placeId ? (placesMap.get(it.placeId) ?? null) : null, activeDestination),
    );
    return {
      ...estimateDayLoad(stops, slot.lodgingCoordinates ?? null, pace),
      budgetMinutes: getDayBudgetMinutes(pace, slot.capacityFactor),
    };
  }, [dayItems, trip?.pace, selectedDate, activeDestination, reservations, placesMap]);

  // Distância total do dia
  const dayTotalKm = useMemo(() => {
    let total = 0;
    let prev: Place | null = null;
    for (const it of dayItems) {
      const p = it.placeId ? placesMap.get(it.placeId) ?? null : null;
      if (!p) continue;
      if (prev) total += haversineKm({ lat: prev.lat, lng: prev.lng }, { lat: p.lat, lng: p.lng });
      prev = p;
    }
    return total;
  }, [dayItems, placesMap]);

  // Atalhos de teclado no computador: ←/→ troca dia, N novo item, / busca, Ctrl+Z / Ctrl+Shift+Z
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      // Ctrl+Z / Cmd+Z funciona mesmo fora de inputs
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isInput) {
        e.preventDefault();
        if (e.shiftKey) {
          void undoManager.redo();
        } else {
          void undoManager.undo();
        }
        return;
      }

      if (isInput || addModalOpen || optimizeOpen) return;

      if (e.key === 'ArrowLeft' && selectedDayIndex > 0) {
        e.preventDefault();
        selectDateAndSyncUrl(tripDates[selectedDayIndex - 1]!);
      } else if (e.key === 'ArrowRight' && selectedDayIndex < tripDates.length - 1) {
        e.preventDefault();
        selectDateAndSyncUrl(tripDates[selectedDayIndex + 1]!);
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setAddModalCoords(null);
        setAddModalTab('free');
        setAddModalOpen(true);
      } else if (e.key === '/') {
        e.preventDefault();
        setAddModalCoords(null);
        setAddModalTab('search');
        setAddModalOpen(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDayIndex, tripDates, selectDateAndSyncUrl, addModalOpen, optimizeOpen]);

  // Redimensionamento da coluna esquerda no desktop
  const startResize = () => {
    resizingRef.current = true;
    const onMove = (ev: MouseEvent) => {
      if (!resizingRef.current) return;
      const clamped = Math.max(320, Math.min(640, ev.clientX));
      setSidebarWidth(clamped);
    };
    const onUp = () => {
      resizingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Sensores dnd-kit: mouse, toque (segurar 220ms) e teclado
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Detecção de colisão híbrida: prioriza ponteiro exato sobre carimbos da Fita e Banco de Ideias
  const collisionDetection: CollisionDetection = useCallback((args) => {
    const pointerCollisions = pointerWithin(args);
    if (pointerCollisions.length > 0) {
      const special = pointerCollisions.find((c) => {
        const id = String(c.id);
        return id.startsWith('day-drop:') || id === 'ideas-drop';
      });
      if (special) return [special];
      return pointerCollisions;
    }
    return closestCenter(args);
  }, []);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const draggedItem = itemsById.get(String(active.id));
    if (!draggedItem) return;

    const overId = String(over.id);

    // 1. Soltou num carimbo da Fita da Viagem (day-drop:YYYY-MM-DD)
    if (overId.startsWith('day-drop:')) {
      const targetDate = overId.replace('day-drop:', '');
      if (targetDate === draggedItem.date) return;
      const targetList = itemsByDate.get(targetDate) ?? [];
      const lastKey = targetList[targetList.length - 1]?.orderKey ?? null;
      await updateRecord(
        'itinerary_items',
        draggedItem.id,
        { date: targetDate, orderKey: orderKeyBetween(lastKey, null) },
        { recordUndo: true, undoLabel: 'move_item_day' },
      );
      return;
    }

    // 2. Soltou na zona do Banco de Ideias
    if (overId === 'ideas-drop') {
      if (draggedItem.date === null) return;
      const lastKey = ideaItems[ideaItems.length - 1]?.orderKey ?? null;
      await updateRecord(
        'itinerary_items',
        draggedItem.id,
        { date: null, orderKey: orderKeyBetween(lastKey, null) },
        { recordUndo: true, undoLabel: 'move_to_ideas' },
      );
      return;
    }

    // 3. Soltou sobre outro item (dentro do mesmo dia, entre banco de ideias e dia, etc.)
    const overItem = itemsById.get(overId);
    if (!overItem) return;

    const targetDate = overItem.date;
    const targetKey = targetDate ?? '__ideas__';
    const listWithoutDragged = (itemsByDate.get(targetKey) ?? []).filter(
      (i) => i.id !== draggedItem.id,
    );
    const overIndex = listWithoutDragged.findIndex((i) => i.id === overItem.id);
    if (overIndex === -1) return;

    const sameContainer = draggedItem.date === targetDate;
    const originalList = itemsByDate.get(targetKey) ?? [];
    const oldIndex = originalList.findIndex((i) => i.id === draggedItem.id);

    let insertAfter = false;
    if (sameContainer && oldIndex !== -1 && oldIndex < overIndex + 1) {
      insertAfter = true;
    }

    const beforeKey = insertAfter
      ? listWithoutDragged[overIndex]?.orderKey ?? null
      : listWithoutDragged[overIndex - 1]?.orderKey ?? null;
    const afterKey = insertAfter
      ? listWithoutDragged[overIndex + 1]?.orderKey ?? null
      : listWithoutDragged[overIndex]?.orderKey ?? null;

    const newOrderKey = orderKeyBetween(beforeKey, afterKey);
    await updateRecord(
      'itinerary_items',
      draggedItem.id,
      { date: targetDate, orderKey: newOrderKey },
      { recordUndo: true, undoLabel: 'reorder_item' },
    );
  };

  // Otimizar ordem do dia (vizinho mais próximo + 2-opt em @bordo/core)
  const handlePrepareOptimize = () => {
    const stops = dayItems.map((it) => {
      const p = it.placeId ? placesMap.get(it.placeId) : null;
      return {
        id: it.id,
        coordinates: p ? { lat: p.lat, lng: p.lng } : null,
        startTime: it.startTime,
      };
    });
    const startAnchor =
      tonightLodging?.destinationLat && tonightLodging?.destinationLng
        ? { lat: tonightLodging.destinationLat, lng: tonightLodging.destinationLng }
        : null;

    const res = optimizeDayOrder(stops, startAnchor);
    setOptimizeResult(res);
    setOptimizeOpen(true);
  };

  const handleConfirmOptimize = async () => {
    if (!optimizeResult || !optimizeResult.changed) return;
    const newKeys = orderKeysBetween(null, null, optimizeResult.optimizedOrderIds.length);
    await batchUpdateRecords(
      'itinerary_items',
      optimizeResult.optimizedOrderIds.map((id, idx) => ({
        id,
        changes: { orderKey: newKeys[idx]! },
      })),
      { recordUndo: true, undoLabel: 'optimize_day' },
    );
    setOptimizeOpen(false);
  };

  const handleClearDay = async () => {
    if (dayItems.length === 0) return;
    const ts = new Date().toISOString();
    await batchUpdateRecords(
      'itinerary_items',
      dayItems.map((it) => ({ id: it.id, changes: { deletedAt: ts } })),
      { recordUndo: true, undoLabel: 'clear_day' },
    );
  };

  const handleSaveDayNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeDayNote) {
      await updateRecord('day_notes', activeDayNote.id, {
        title: noteTitle.trim() || null,
        note: noteText.trim(),
      });
    } else if (noteTitle.trim() || noteText.trim()) {
      await createRecord('day_notes', {
        tripId,
        date: selectedDate,
        title: noteTitle.trim() || null,
        note: noteText.trim(),
      });
    }
    setEditingNote(false);
  };

  const handleBatchMove = async () => {
    if (selectedBatchIds.size === 0 || !batchTargetDate) return;
    const destDate = batchTargetDate === '__ideas__' ? null : batchTargetDate;
    const existingList = itemsByDate.get(batchTargetDate) ?? [];
    const lastKey = existingList[existingList.length - 1]?.orderKey ?? null;
    const ids = Array.from(selectedBatchIds);
    const keys = orderKeysBetween(lastKey, null, ids.length);

    await batchUpdateRecords(
      'itinerary_items',
      ids.map((id, idx) => ({ id, changes: { date: destDate, orderKey: keys[idx]! } })),
      { recordUndo: true, undoLabel: 'batch_move' },
    );

    setSelectedBatchIds(new Set());
    setMultiSelectMode(false);
  };

  const lastOrderKeyForDate = (date: string | null): string | null => {
    const list = itemsByDate.get(date ?? '__ideas__') ?? [];
    return list[list.length - 1]?.orderKey ?? null;
  };

  if (trip === undefined) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!trip) {
    return (
      <div className="p-8 max-w-lg mx-auto">
        <EmptyState
          title={t('trips.notFound.title')}
          description={t('trips.notFound.description')}
          action={
            <Button asChild>
              <Link to="/">{t('nav.trips')}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const distanceUnit = profile?.distanceUnit ?? 'km';
  const isLastDay = selectedDayIndex === tripDates.length - 1;
  const selectedItem = selectedItemId ? itemsById.get(selectedItemId) ?? null : null;
  const draggedItem = activeDragId ? itemsById.get(activeDragId) ?? null : null;

  const sheetHeightClass =
    sheet.stage === 'collapsed'
      ? 'h-24'
      : sheet.stage === 'half'
        ? 'h-[52dvh]'
        : 'h-[calc(100dvh-11.5rem)]';

  const handleDeleteItem = (item: ItineraryItem) =>
    void deleteWithFeedback(
      { kind: 'delete', table: 'itinerary_items', id: item.id },
      { undoLabel: 'delete_item', toast: t('itinerary.itemDeleted', { title: item.title }) },
    );

  const handleBatchDelete = async () => {
    const ids = [...selectedBatchIds];
    await deleteWithFeedback(
      ids.map((id) => ({ kind: 'delete' as const, table: 'itinerary_items' as const, id })),
      { undoLabel: 'batch_delete', toast: t('itinerary.batchDeleted', { count: ids.length }) },
    );
    setSelectedBatchIds(new Set());
    setMultiSelectMode(false);
  };

  // Conteúdo da coluna de roteiro (reutilizado no painel esquerdo desktop e no BottomSheet mobile)
  const renderDayPanelContent = () => (
    <div className="flex flex-col gap-3 p-3.5 pb-8">
      {/* Barra superior: Vistas (Roteiro / Linha do tempo / Calendário) + Undo/Redo + Adicionar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-0.5 rounded-xl border border-line bg-surface-muted p-0.5">
          {(
            [
              { id: 'list', icon: List, label: t('itinerary.views.list') },
              { id: 'timeline', icon: Clock, label: t('itinerary.views.timeline') },
              { id: 'calendar', icon: CalendarIcon, label: t('itinerary.views.calendar') },
            ] as const
          ).map((v) => {
            const VIcon = v.icon;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id)}
                data-testid={`view-mode-${v.id}`}
                className={cn(
                  'inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer',
                  viewMode === v.id
                    ? 'bg-surface text-ink shadow-[var(--shadow-paper-sm)]'
                    : 'text-ink-muted hover:text-ink',
                )}
              >
                <VIcon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{v.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => void undoManager.undo()}
            data-testid="undo-btn"
            aria-label={t('common.undo')}
            title={`${t('common.undo')} (Ctrl+Z)`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-ink hover:bg-surface-muted disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={() => void undoManager.redo()}
            data-testid="redo-btn"
            aria-label={t('common.redo')}
            title={`${t('common.redo')} (Ctrl+Shift+Z)`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-ink hover:bg-surface-muted disabled:opacity-40 cursor-pointer"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <Button
            size="sm"
            onClick={() => {
              setAddModalCoords(null);
              setAddModalTab('search');
              setAddModalOpen(true);
            }}
            data-testid="add-item-btn"
          >
            <Plus className="h-4 w-4" />
            <span>{t('itinerary.addItem')}</span>
          </Button>
        </div>
      </div>

      {/* Banco de Ideias recolhível */}
      <IdeaBankDropZone
        expanded={ideaBankOpen}
        onToggle={() => setIdeaBankOpen((v) => !v)}
        count={ideaItems.length}
      >
        {ideaItems.length === 0 ? (
          <p className="py-2 text-center text-xs text-ink-muted">{t('itinerary.ideaBankEmpty')}</p>
        ) : (
          <SortableContext
            items={ideaItems.map((i) => i.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-2">
              {ideaItems.map((it) => (
                <SortableItineraryItemCard
                  key={it.id}
                  item={it}
                  place={it.placeId ? placesMap.get(it.placeId) ?? null : null}
                  orderNumber={null}
                  dayColor="var(--color-amber)"
                  isSelected={it.id === selectedItemId}
                  multiSelectMode={multiSelectMode}
                  isCheckedForBatch={selectedBatchIds.has(it.id)}
                  onToggleBatch={(id) =>
                    setSelectedBatchIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      return next;
                    })
                  }
                  onSelect={(id) => setSelectedItemId(id)}
                      onDelete={handleDeleteItem}
                      showDoneCheck={tripStarted}
                  onToggleDone={(item) =>
                    void updateRecord(
                      'itinerary_items',
                      item.id,
                      { status: item.status === 'done' ? 'planned' : 'done' },
                      { recordUndo: true, undoLabel: 'toggle_done' },
                    )
                  }
                />
              ))}
            </div>
          </SortableContext>
        )}
      </IdeaBankDropZone>

      {/* Barra de seleção múltipla ativa */}
      {multiSelectMode && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-terracotta/40 bg-terracotta/10 p-2.5">
          <span className="text-xs font-semibold text-ink">
            {t('itinerary.moveSelectedTo', { count: selectedBatchIds.size })}
          </span>
          <Select
            value={batchTargetDate}
            onChange={(e) => setBatchTargetDate(e.target.value)}
            className="min-h-9 flex-1 text-xs"
          >
            <option value="">{t('itinerary.chooseDay')}</option>
            <option value="__ideas__">{t('itinerary.ideaBank')}</option>
            {tripDates.map((d, idx) => (
              <option key={d} value={d}>
                {t('itinerary.dayNumber', { number: idx + 1 })} · {formatShortDate(d)}
              </option>
            ))}
          </Select>
          <Button
            size="sm"
            disabled={selectedBatchIds.size === 0 || !batchTargetDate}
            onClick={() => void handleBatchMove()}
          >
            {t('itinerary.move')}
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={selectedBatchIds.size === 0}
            onClick={() => void handleBatchDelete()}
            data-testid="batch-delete-btn"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t('itinerary.deleteSelected')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setMultiSelectMode(false);
              setSelectedBatchIds(new Set());
            }}
          >
            {t('common.cancel')}
          </Button>
        </div>
      )}

      {/* Cabeçalho do Dia selecionado */}
      <div className="rounded-2xl border border-line bg-surface p-3.5 space-y-2.5 shadow-[var(--shadow-paper-sm)]">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: selectedDayColor }}
              />
              <span className="tabular-nums text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t('itinerary.dayNumber', { number: selectedDayIndex + 1 })} · {formatWeekdayShort(selectedDate)},{' '}
                {formatShortDate(selectedDate)}
              </span>
            </div>
            <h2 className="mt-0.5 font-serif text-xl font-bold text-ink truncate">
              {activeDestination?.name ?? t('itinerary.tripDay')}
            </h2>
          </div>

          {/* Menu do dia */}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                data-testid="day-menu-btn"
                aria-label={t('itinerary.dayOptions')}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface-elevated text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={6}
                className="z-50 w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-[var(--shadow-paper-lg)]"
              >
                <DropdownMenu.Item
                  onSelect={handlePrepareOptimize}
                  className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm text-ink outline-none hover:bg-surface-muted cursor-pointer"
                >
                  <Route className="h-4 w-4 text-seagreen" />
                  {t('itinerary.optimizeDay')}
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => {
                    setNoteTitle(activeDayNote?.title ?? '');
                    setNoteText(activeDayNote?.note ?? '');
                    setEditingNote(true);
                  }}
                  className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm text-ink outline-none hover:bg-surface-muted cursor-pointer"
                >
                  <StickyNote className="h-4 w-4 text-terracotta" />
                  {t('itinerary.addNote')}
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => setMultiSelectMode((v) => !v)}
                  className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm text-ink outline-none hover:bg-surface-muted cursor-pointer"
                >
                  <CheckSquare className="h-4 w-4 text-ink-muted" />
                  {t('itinerary.selectMultiple')}
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="my-1 h-px bg-line" />
                <DropdownMenu.Item
                  onSelect={() => void handleClearDay()}
                  className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm text-danger outline-none hover:bg-danger-soft cursor-pointer"
                >
                  <Eraser className="h-4 w-4" />
                  {t('itinerary.clearDay')}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>

        {/* Metadados do dia: hospedagem + distância + progresso + duração */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {!isLastDay &&
            (tonightLodging ? (
              <Badge variant="seagreen" className="max-w-full truncate">
                <BedDouble className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {t('itinerary.lodgingTonight', { name: tonightLodging.provider })}
                </span>
              </Badge>
            ) : (
              <Link to={`/trips/${trip.id}/reservations?date=${selectedDate}&type=lodging`}>
                <Badge variant="danger" data-testid="day-missing-lodging-badge">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {t('itinerary.noLodgingAlert')}
                </Badge>
              </Link>
            ))}

          {dayItems.length > 0 && (
            <Badge variant="default" className="tabular-nums">
              {tripStarted
                ? t('itinerary.doneProgress', {
                    done: dayItems.filter((i) => i.status === 'done').length,
                    total: dayItems.length,
                  })
                : t('itinerary.stopsCount', { count: dayItems.length })}
            </Badge>
          )}

          {dayLoad && (
            <Badge
              variant="default"
              className="tabular-nums"
              title={t('itinerary.dayLoadHint')}
              data-testid="day-load-badge"
            >
              <Clock className="h-3 w-3" />
              {trip.pace
                ? t('itinerary.dayLoad', {
                    time: formatDayTotal(dayLoad.activeMinutes),
                    budget: formatDayTotal(dayLoad.budgetMinutes),
                  })
                : t('itinerary.totalDuration', { time: formatDayTotal(dayLoad.activeMinutes) })}
            </Badge>
          )}

          {dayTotalKm > 0 && (
            <Badge className="tabular-nums">
              {t('itinerary.dayTotalDistance', {
                distance: formatDistance(dayTotalKm, distanceUnit),
              })}
            </Badge>
          )}
        </div>

        <DayWeatherLine
          weather={weather.byDate.get(selectedDate)}
          onOpenPlanB={() => setRainyDayOpen(true)}
        />

        {/* Atalhos rápidos do dia: Autoplanejar + Choveu? Plano B + Otimizar rota + Descobrir na cidade */}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setAutoPlanOpen(true)}
            data-testid="day-auto-plan-btn"
            className="h-8 text-xs border-terracotta/40 text-terracotta hover:bg-terracotta/10"
          >
            <Wand2 className="h-3.5 w-3.5" />
            {t('autoPlan.button')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setRainyDayOpen(true)}
            data-testid="day-rainy-plan-btn"
            className="h-8 text-xs border-seagreen/45 text-seagreen hover:bg-seagreen-soft/50"
          >
            <CloudRain className="h-3.5 w-3.5" />
            {t('rainyDay.button')}
          </Button>
          {dayItems.length >= 2 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handlePrepareOptimize}
              data-testid="day-quick-optimize-btn"
              className="h-8 text-xs"
            >
              <Route className="h-3.5 w-3.5 text-seagreen" />
              {t('itinerary.optimizeShort')}
            </Button>
          )}
          {activeDestination && (
            <Button asChild size="sm" variant="ghost" className="h-8 text-xs text-terracotta">
              <Link
                to={`/trips/${trip.id}/discover?city=${encodeURIComponent(activeDestination.name)}`}
                data-testid="day-discover-city-link"
              >
                <Compass className="h-3.5 w-3.5" />
                {t('itinerary.discoverInCity', { city: activeDestination.name })}
              </Link>
            </Button>
          )}
        </div>

        {/* Faixa fixa persistente quando Plano B de chuva está ativo (sobrevive a fechar o app!) */}
        {hasActiveRainyPlanB && (
          <div
            data-testid="rainy-plan-b-active-banner"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-seagreen/45 bg-seagreen-soft/65 px-3 py-2 text-xs text-ink"
          >
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <Umbrella className="h-4 w-4 text-seagreen shrink-0" />
              {t('rainyDay.activeBanner')}
            </span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={revertingRainy}
              onClick={async () => {
                setRevertingRainy(true);
                try {
                  await revertRainyPlanB(trip.id, selectedDate);
                } finally {
                  setRevertingRainy(false);
                }
              }}
              data-testid="rainy-plan-b-revert-btn"
              className="h-8 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('rainyDay.revertBtn')}
            </Button>
          </div>
        )}

        {/* Nota do dia */}
        {editingNote ? (
          <form onSubmit={(e) => void handleSaveDayNote(e)} className="space-y-2 pt-1">
            <Input
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder={t('itinerary.noteTitlePlaceholder')}
              className="min-h-9 text-xs"
            />
            <Textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder={t('itinerary.noteTextPlaceholder')}
              className="min-h-20 text-xs"
            />
            <div className="flex justify-end gap-1.5">
              <Button size="sm" variant="ghost" type="button" onClick={() => setEditingNote(false)}>
                {t('common.cancel')}
              </Button>
              <Button size="sm" type="submit">
                {t('common.save')}
              </Button>
            </div>
          </form>
        ) : activeDayNote && (activeDayNote.title || activeDayNote.note) ? (
          <button
            type="button"
            onClick={() => {
              setNoteTitle(activeDayNote.title ?? '');
              setNoteText(activeDayNote.note);
              setEditingNote(true);
            }}
            className="w-full rounded-xl bg-amber-soft/60 px-3 py-2 text-left text-xs text-ink border border-amber/30 cursor-pointer"
          >
            {activeDayNote.title && <p className="font-semibold">{activeDayNote.title}</p>}
            {activeDayNote.note && <p className="mt-0.5 text-ink-muted">{activeDayNote.note}</p>}
          </button>
        ) : null}
      </div>

      {/* Blocos de transporte (voos, trens, ônibus) cadastrados em Reservas para este dia */}
      {dayTransports.map((tr) => (
        <Link
          key={tr.id}
          to={`/trips/${trip.id}/reservations`}
          className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-seagreen/50 bg-seagreen-soft/50 px-3 py-2 text-xs text-ink hover:bg-seagreen-soft"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Plane className="h-4 w-4 shrink-0 text-seagreen" />
            <div className="min-w-0">
              <p className="font-semibold truncate">{tr.provider}</p>
              <p className="tabular-nums text-[11px] text-ink-muted">
                {tr.startAt.slice(11, 16)} → {tr.endAt.slice(11, 16)}
                {tr.gateOrPlatform ? ` · ${tr.gateOrPlatform}` : ''}
              </p>
            </div>
          </div>
          {tr.confirmationCode && (
            <code className="shrink-0 rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] font-bold">
              {tr.confirmationCode}
            </code>
          )}
        </Link>
      ))}

      {/* Lista do dia ou Linha do Tempo */}
      {viewMode === 'timeline' ? (
        <DayTimelineView
          items={dayItems}
          dayColor={selectedDayColor}
          onSelectItem={(id) => setSelectedItemId(id)}
        />
      ) : dayItems.length === 0 ? (
        <EmptyState
          title={t('itinerary.emptyDay.title')}
          description={t('itinerary.emptyDay.description')}
          illustration="notebook"
          action={
            <Button
              size="sm"
              onClick={() => {
                setAddModalCoords(null);
                setAddModalTab('search');
                setAddModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              {t('itinerary.addItem')}
            </Button>
          }
        />
      ) : (
        <SortableContext
          items={dayItems.map((i) => i.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-0.5" data-testid="day-items-list">
            {(() => {
              let pinNum = 0;
              return dayItems.map((it, idx) => {
                const place = it.placeId ? placesMap.get(it.placeId) ?? null : null;
                const nextItem = dayItems[idx + 1];
                const nextPlace = nextItem?.placeId
                  ? placesMap.get(nextItem.placeId) ?? null
                  : null;
                if (place) pinNum += 1;
                const currentPin = place ? pinNum : null;

                return (
                  <div key={it.id}>
                    <SortableItineraryItemCard
                      item={it}
                      place={place}
                      orderNumber={currentPin}
                      dayColor={selectedDayColor}
                      isSelected={it.id === selectedItemId}
                      multiSelectMode={multiSelectMode}
                      isCheckedForBatch={selectedBatchIds.has(it.id)}
                      onToggleBatch={(id) =>
                        setSelectedBatchIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(id)) next.delete(id);
                          else next.add(id);
                          return next;
                        })
                      }
                      onSelect={(id) => setSelectedItemId(id)}
                      onDelete={handleDeleteItem}
                      showDoneCheck={tripStarted}
                      onToggleDone={(item) =>
                        void updateRecord(
                          'itinerary_items',
                          item.id,
                          { status: item.status === 'done' ? 'planned' : 'done' },
                          { recordUndo: true, undoLabel: 'toggle_done' },
                        )
                      }
                    />
                    {place && nextPlace && (
                      <TravelConnector
                        from={place}
                        to={nextPlace}
                        distanceUnit={distanceUnit}
                      />
                    )}
                  </div>
                );
              });
            })()}
          </div>
        </SortableContext>
      )}

      <p className="hidden lg:block text-center text-[11px] text-ink-muted pt-2">
        {t('itinerary.shortcuts')}
      </p>
    </div>
  );

  return (
    <TripShellLayout
      tripId={trip.id}
      tripTitle={trip.title}
      alertCount={health?.alerts.length ?? 0}
      fullHeight
    >
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragEnd={(e) => void handleDragEnd(e)}
      >
        {/* Fita da Viagem fixa no topo (navegação principal + drop zones entre dias) */}
        <TripRibbon
          tripDates={tripDates}
          selectedDate={selectedDate}
          onSelectDate={selectDateAndSyncUrl}
          destinations={sortedDestinations}
          lodgingNightsSet={lodgingNightsSet}
          alerts={health?.alerts ?? []}
          colorSeed={trip.colorSeed}
        />

        {/* Vista Calendário ocupa a área inteira */}
        {viewMode === 'calendar' ? (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-2">
              <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-muted p-0.5">
                {(['list', 'timeline', 'calendar'] as ViewMode[]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setViewMode(v)}
                    className={cn(
                      'min-h-8 rounded-lg px-3 text-xs font-medium cursor-pointer',
                      viewMode === v ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted',
                    )}
                  >
                    {t(`itinerary.views.${v}`)}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex-1 min-h-0">
              <TripCalendarView
                tripDates={tripDates}
                selectedDate={selectedDate}
                destinations={sortedDestinations}
                itemsByDate={itemsByDate}
                lodgingNightsSet={lodgingNightsSet}
                colorSeed={trip.colorSeed}
                onSelectDay={(d) => {
                  selectDateAndSyncUrl(d);
                  setViewMode('list');
                }}
              />
            </div>
          </div>
        ) : (
          /* Layout Principal: Desktop (coluna redimensionável + mapa) | Celular (mapa fundo + BottomSheet 3 alturas) */
          <div className="relative flex flex-1 min-h-0 overflow-hidden">
            {isDesktop && (
              <>
                {/* Desktop: Coluna esquerda redimensionável */}
                <aside
                  style={{ width: sidebarWidth }}
                  className="flex shrink-0 flex-col border-r border-line bg-paper overflow-y-auto thin-scrollbar"
                >
                  {renderDayPanelContent()}
                </aside>

                {/* Alça de redimensionamento desktop */}
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={t('itinerary.resizePanel')}
                  onMouseDown={startResize}
                  className="w-1.5 shrink-0 cursor-col-resize bg-transparent hover:bg-terracotta/40 transition-colors"
                />
              </>
            )}

            {/* Mapa (direita no desktop, fundo tela cheia no celular) */}
            <div className="relative flex-1 min-h-0">
              <TripMap
                selectedDate={selectedDate}
                tripDates={tripDates}
                colorSeed={trip.colorSeed}
                destinations={sortedDestinations}
                items={items ?? []}
                placesMap={placesMap}
                lodgings={lodgings}
                selectedItemId={selectedItemId}
                onSelectItem={(id) => {
                  setSelectedItemId(id);
                  const el = document.querySelector(`[data-testid="itinerary-item-${id}"]`);
                  el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }}
                onMapLongPress={(coords) => {
                  setAddModalCoords(coords);
                  setAddModalTab('free');
                  setAddModalOpen(true);
                }}
              />

              {/* Painel de detalhes sobre o mapa no desktop (sem trocar de tela) */}
              <ItemDetailDrawer
                item={selectedItem}
                place={selectedItem?.placeId ? placesMap.get(selectedItem.placeId) ?? null : null}
                tripDates={tripDates}
                onClose={() => setSelectedItemId(null)}
              />
            </div>

            {/* Celular (< 1024px): Painel deslizante embaixo com 3 alturas (recolhido, meio, cheio) */}
            {!isDesktop && (
              <section
                ref={sheet.sheetRef}
                data-testid="mobile-bottom-sheet"
                data-sheet-stage={sheet.stage}
                style={sheet.dragHeight === null ? undefined : { height: sheet.dragHeight }}
                className={cn(
                  'fixed inset-x-0 bottom-16 z-30 flex flex-col rounded-t-3xl border-t border-line bg-paper shadow-[var(--shadow-paper-lg)]',
                  // Durante o arraste o painel segue o dedo, sem animação atrasando
                  sheet.dragHeight === null &&
                    'transition-[height] duration-200 motion-reduce:transition-none',
                  sheetHeightClass,
                )}
              >
                <button
                  type="button"
                  ref={sheet.handleRef}
                  onClick={sheet.onHandleClick}
                  data-testid="bottom-sheet-handle"
                  aria-label={t('itinerary.togglePanelHeight')}
                  className="flex shrink-0 touch-none select-none flex-col items-center gap-1.5 pb-3 pt-2.5 px-4 cursor-grab active:cursor-grabbing"
                >
                  <span className="h-1.5 w-12 rounded-full bg-line-strong" />
                  <div className="flex w-full items-center justify-between text-xs text-ink-muted">
                    <span className="font-serif font-semibold text-ink">
                      {activeDestination?.name ?? formatShortDate(selectedDate)}
                    </span>
                    <span className="tabular-nums">
                      {t('itinerary.stopsCount', { count: dayItems.length })}
                    </span>
                  </div>
                </button>

                {(sheet.stage !== 'collapsed' || sheet.dragHeight !== null) && (
                  <div
                    ref={sheet.contentRef}
                    className="flex-1 min-h-0 overflow-y-auto overscroll-contain thin-scrollbar"
                  >
                    {renderDayPanelContent()}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        <DragOverlay>
          {draggedItem ? (
            <div className="rounded-2xl border-2 border-terracotta bg-surface px-4 py-3 shadow-[var(--shadow-paper-lg)]">
              <p className="font-serif text-sm font-bold text-ink">{draggedItem.title}</p>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Modais */}
      <AddItemModal
        open={addModalOpen}
        onOpenChange={setAddModalOpen}
        tripId={trip.id}
        tripDates={tripDates}
        defaultDate={selectedDate}
        baseCurrency={trip.baseCurrency}
        lastOrderKeyForDate={lastOrderKeyForDate}
        biasCoords={
          activeDestination
            ? { lat: activeDestination.lat, lng: activeDestination.lng }
            : undefined
        }
        initialCoords={addModalCoords}
        defaultTab={addModalTab}
      />

      <OptimizeDayModal
        open={optimizeOpen}
        onOpenChange={setOptimizeOpen}
        date={selectedDate}
        result={optimizeResult}
        itemsById={itemsById}
        distanceUnit={distanceUnit}
        onConfirm={() => void handleConfirmOptimize()}
      />

      <AutoPlanModal
        key={trip.pace}
        open={autoPlanOpen}
        savedPace={trip.pace}
        onOpenChange={setAutoPlanOpen}
        tripId={trip.id}
        selectedDate={selectedDate}
        activeDestination={activeDestination}
        allItems={items ?? []}
        placesMap={placesMap}
        reservations={reservations ?? []}
        distanceUnit={distanceUnit}
      />

      <RainyDayModal
        open={rainyDayOpen}
        onOpenChange={setRainyDayOpen}
        tripId={trip.id}
        rainyDate={selectedDate}
        defaultWindow="full_day"
        activeDestination={activeDestination}
        allItems={items ?? []}
        placesMap={placesMap}
        reservations={reservations ?? []}
      />
    </TripShellLayout>
  );
}
