import { describe, expect, it } from 'vitest';
import {
  buildBalkans2027DemoTrip,
  computeTrackDistanceKm,
  createSyncMetadata,
  detectStepsFromTrackPoints,
  generateSimulatedStayTrack,
  matchPhotoToStep,
  parseTrackImport,
  reconcilePhotosWithSteps,
  type TripPhoto,
  type TripStep,
} from '../src/index.js';

describe('Fase 4 — Detecção de Passos, Encaixe EXIF e Parser GPX/JSON', () => {
  it('detecta Passo quando o viajante fica mais de 30 min dentro de 150 m e associa ao Parlamento da Hungria', () => {
    const demo = buildBalkans2027DemoTrip('test-user');
    const parliament = demo.places.find((p) => p.name === 'Parlamento da Hungria')!;
    expect(parliament).toBeDefined();

    const simulated = generateSimulatedStayTrack({
      date: '2027-04-26',
      targetLat: parliament.lat,
      targetLng: parliament.lng,
      startHour: 10,
      stayMinutes: 45,
      tzOffset: '+02:00',
    });

    const detected = detectStepsFromTrackPoints(simulated, {
      places: demo.places,
      itineraryItems: demo.itineraryItems,
    });

    expect(detected).toHaveLength(1);
    const step = detected[0]!;
    expect(step.date).toBe('2027-04-26');
    expect(step.durationMinutes).toBeGreaterThanOrEqual(45);
    expect(step.placeId).toBe(parliament.id);
    expect(step.title).toBe('Parlamento da Hungria');
    expect(step.itineraryItemId).not.toBeNull();
  });

  it('não gera Passo quando a permanência é menor que 30 minutos ou há deslocamento contínuo', () => {
    const quickStop = [
      { recordedAt: '2027-04-26T09:00:00Z', lat: 47.5071, lng: 19.0457, accuracyMeters: 10 },
      { recordedAt: '2027-04-26T09:12:00Z', lat: 47.5072, lng: 19.0458, accuracyMeters: 10 },
      { recordedAt: '2027-04-26T09:24:00Z', lat: 47.5071, lng: 19.0459, accuracyMeters: 10 },
      // Sai andando > 300 m antes de completar 30 min
      { recordedAt: '2027-04-26T09:32:00Z', lat: 47.5030, lng: 19.0400, accuracyMeters: 10 },
      { recordedAt: '2027-04-26T09:45:00Z', lat: 47.4980, lng: 19.0350, accuracyMeters: 10 },
    ];

    const detected = detectStepsFromTrackPoints(quickStop);
    expect(detected).toHaveLength(0);
    expect(computeTrackDistanceKm(quickStop)).toBeGreaterThan(1.0);
  });

  it('ignora pontos com baixa precisão (> 250 m) e preserva título editado de passo existente ao reprocessar', () => {
    const demo = buildBalkans2027DemoTrip('test-user');
    const parliament = demo.places.find((p) => p.name === 'Parlamento da Hungria')!;
    const simulated = generateSimulatedStayTrack({
      date: '2027-04-26',
      targetLat: parliament.lat,
      targetLng: parliament.lng,
      startHour: 10,
      stayMinutes: 45,
      tzOffset: '+02:00',
    });

    // Inserir ponto com ruído absurdo (precisão 800 m) no meio da permanência
    const withNoise = [
      ...simulated,
      {
        recordedAt: '2027-04-26T08:20:00.000Z',
        lat: 47.5200,
        lng: 19.0900,
        accuracyMeters: 800,
      },
    ];

    const existingStep: TripStep = {
      ...createSyncMetadata('test-user', ['title', 'note'], '2027-04-26T12:00:00Z', 'step-existing-1'),
      tripId: demo.trip.id,
      date: '2027-04-26',
      startedAt: '2027-04-26T08:00:00.000Z',
      endedAt: '2027-04-26T08:45:00.000Z',
      centerLat: parliament.lat,
      centerLng: parliament.lng,
      placeId: parliament.id,
      itineraryItemId: null,
      title: 'Visita guiada inesquecível ao Parlamento',
      note: 'A cúpula dourada impressiona pessoalmente.',
      isAutoDetected: true,
    };

    const detected = detectStepsFromTrackPoints(withNoise, {
      places: demo.places,
      itineraryItems: demo.itineraryItems,
      existingSteps: [existingStep],
    });

    expect(detected).toHaveLength(1);
    expect(detected[0]!.existingStepId).toBe('step-existing-1');
    expect(detected[0]!.title).toBe('Visita guiada inesquecível ao Parlamento');
  });

  it('encaixa foto EXIF automaticamente por horário + GPS, por GPS no mesmo dia e por fallback de horário', () => {
    const stepParliament: TripStep = {
      ...createSyncMetadata('test-user', ['title'], '2027-04-26T10:00:00Z', 'step-parl'),
      tripId: 'trip-1',
      date: '2027-04-26',
      startedAt: '2027-04-26T08:00:00.000Z',
      endedAt: '2027-04-26T08:50:00.000Z',
      centerLat: 47.5071,
      centerLng: 19.0457,
      placeId: 'place-parl',
      itineraryItemId: null,
      title: 'Parlamento da Hungria',
      note: '',
      isAutoDetected: true,
    };

    const stepBastion: TripStep = {
      ...createSyncMetadata('test-user', ['title'], '2027-04-26T14:00:00Z', 'step-bastion'),
      tripId: 'trip-1',
      date: '2027-04-26',
      startedAt: '2027-04-26T12:30:00.000Z',
      endedAt: '2027-04-26T13:30:00.000Z',
      centerLat: 47.5022,
      centerLng: 19.0348,
      placeId: 'place-bastion',
      itineraryItemId: null,
      title: 'Bastião dos Pescadores',
      note: '',
      isAutoDetected: true,
    };

    const steps = [stepParliament, stepBastion];

    // 1. Foto com horário + GPS no Parlamento
    const m1 = matchPhotoToStep(
      { takenAt: '2027-04-26T08:25:00.000Z', lat: 47.5072, lng: 19.0456 },
      steps,
    );
    expect(m1?.stepId).toBe('step-parl');
    expect(m1?.confidence).toBe('time_and_gps');

    // 2. Foto fora da janela de horário mas com GPS exatamente no Bastião no mesmo dia
    const m2 = matchPhotoToStep(
      { takenAt: '2027-04-26T15:00:00.000Z', lat: 47.5023, lng: 19.0349 },
      steps,
    );
    expect(m2?.stepId).toBe('step-bastion');
    expect(m2?.confidence).toBe('gps_proximity');

    // 3. Foto sem GPS mas tirada durante o passo do Bastião
    const m3 = matchPhotoToStep(
      { takenAt: '2027-04-26T13:00:00.000Z', lat: null, lng: null },
      steps,
    );
    expect(m3?.stepId).toBe('step-bastion');
    expect(m3?.confidence).toBe('time_window');

    // 4. Reconciliação em lote
    const unlinkedPhoto: TripPhoto = {
      ...createSyncMetadata('test-user', ['caption'], '2027-04-26T08:30:00Z', 'photo-1'),
      tripId: 'trip-1',
      stepId: null,
      takenAt: '2027-04-26T08:30:00.000Z',
      lat: 47.50715,
      lng: 19.04575,
      blobId: 'blob-1',
      fileName: 'parlamento.jpg',
      mimeType: 'image/jpeg',
      fileSize: 2048,
      localPath: '',
      remoteFile: null,
      caption: '',
      exifSource: 'exif',
    };
    const assignments = reconcilePhotosWithSteps([unlinkedPhoto], steps);
    expect(assignments).toHaveLength(1);
    expect(assignments[0]!.stepId).toBe('step-parl');
  });

  it('importa corretamente trilhas GPX XML e JSON', () => {
    const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1">
  <trk><trkseg>
    <trkpt lat="47.5071" lon="19.0457"><ele>110</ele><time>2027-04-26T08:00:00Z</time></trkpt>
    <trkpt lat="47.5072" lon="19.0458"><ele>111</ele><time>2027-04-26T08:40:00Z</time></trkpt>
  </trkseg></trk>
</gpx>`;

    const fromGpx = parseTrackImport(gpx);
    expect(fromGpx).toHaveLength(2);
    expect(fromGpx[0]!.lat).toBeCloseTo(47.5071, 4);
    expect(fromGpx[0]!.altitudeMeters).toBe(110);

    const fromJson = parseTrackImport(
      JSON.stringify({
        points: [
          { lat: 47.5022, lng: 19.0348, recordedAt: '2027-04-26T12:30:00Z', accuracy: 9 },
          { latitude: 47.5023, longitude: 19.0349, time: '2027-04-26T13:15:00Z' },
        ],
      }),
    );
    expect(fromJson).toHaveLength(2);
    expect(fromJson[0]!.accuracyMeters).toBe(9);
  });
});
