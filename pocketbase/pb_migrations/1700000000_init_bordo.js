/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração inicial do Projeto Bordo — PocketBase v0.25+
 * Cria todas as coleções sincronizáveis com suporte a UUID v7 no campo `id`,
 * campo `fieldUpdatedAt` (JSON) para resolução de conflitos campo-a-campo,
 * e regras de acesso isolando dados por conta autenticada.
 */
migrate(
  (app) => {
    const idField = () => ({
      name: 'id',
      type: 'text',
      primaryKey: true,
      required: true,
      min: 15,
      max: 36,
      pattern: '^[a-zA-Z0-9-]+$',
      autogeneratePattern: '[a-z0-9]{15}',
    });

    const syncMetaFields = () => [
      idField(),
      { name: 'ownerId', type: 'text', required: true },
      { name: 'createdAt', type: 'text', required: true },
      { name: 'updatedAt', type: 'text', required: true },
      { name: 'updatedBy', type: 'text', required: true },
      { name: 'deletedAt', type: 'text', required: false },
      { name: 'fieldUpdatedAt', type: 'json', required: false, maxSize: 2000000 },
      { name: 'payload', type: 'json', required: true, maxSize: 5000000 },
    ];

    const ownerRule = '@request.auth.id != "" && ownerId = @request.auth.id';
    const createRule = '@request.auth.id != ""';

    // 1. Coleção padrão `users` já existe no PocketBase — adicionar campos de perfil
    const usersCol = app.findCollectionByNameOrId('users');
    if (usersCol) {
      const extraUserFields = [
        { name: 'locale', type: 'text' },
        { name: 'country', type: 'text' },
        { name: 'homeCurrency', type: 'text' },
        { name: 'distanceUnit', type: 'text' },
        { name: 'firstDayOfWeek', type: 'number' },
      ];
      for (const f of extraUserFields) {
        if (!usersCol.fields.getByName(f.name)) {
          usersCol.fields.add(new Field(f));
        }
      }
      usersCol.createRule = '';
      usersCol.listRule = 'id = @request.auth.id';
      usersCol.viewRule = 'id = @request.auth.id';
      usersCol.updateRule = 'id = @request.auth.id';
      app.save(usersCol);
    }

    // 2. Coleções sincronizáveis do Bordo
    const collectionsSpec = [
      { name: 'bordo_profiles', extraFields: [] },
      { name: 'trips', extraFields: [{ name: 'title', type: 'text' }] },
      { name: 'trip_members', extraFields: [{ name: 'tripId', type: 'text' }] },
      { name: 'destinations', extraFields: [{ name: 'tripId', type: 'text' }] },
      { name: 'day_notes', extraFields: [{ name: 'tripId', type: 'text' }, { name: 'date', type: 'text' }] },
      { name: 'places', extraFields: [{ name: 'name', type: 'text' }] },
      { name: 'itinerary_items', extraFields: [{ name: 'tripId', type: 'text' }, { name: 'date', type: 'text' }] },
      { name: 'reservations', extraFields: [{ name: 'tripId', type: 'text' }, { name: 'type', type: 'text' }] },
      {
        name: 'documents',
        extraFields: [
          { name: 'tripId', type: 'text' },
          {
            name: 'file',
            type: 'file',
            maxSelect: 1,
            maxSize: 26214400, // 25 MB
          },
        ],
      },
      { name: 'checklists', extraFields: [{ name: 'tripId', type: 'text' }] },
      { name: 'checklist_items', extraFields: [{ name: 'tripId', type: 'text' }, { name: 'checklistId', type: 'text' }] },
      { name: 'payment_methods', extraFields: [{ name: 'userId', type: 'text' }] },
      { name: 'currency_lots', extraFields: [{ name: 'userId', type: 'text' }] },
      { name: 'expenses', extraFields: [{ name: 'tripId', type: 'text' }] },
    ];

    for (const spec of collectionsSpec) {
      let existing = null;
      try {
        existing = app.findCollectionByNameOrId(spec.name);
      } catch {
        existing = null;
      }
      if (existing) continue;

      const col = new Collection({
        type: 'base',
        name: spec.name,
        listRule: ownerRule,
        viewRule: ownerRule,
        createRule: createRule,
        updateRule: ownerRule,
        deleteRule: ownerRule,
        fields: [...syncMetaFields(), ...spec.extraFields],
      });
      app.save(col);
    }
  },
  (app) => {
    const names = [
      'expenses',
      'currency_lots',
      'payment_methods',
      'checklist_items',
      'checklists',
      'documents',
      'reservations',
      'itinerary_items',
      'places',
      'day_notes',
      'destinations',
      'trip_members',
      'trips',
      'bordo_profiles',
    ];
    for (const name of names) {
      try {
        const col = app.findCollectionByNameOrId(name);
        if (col) app.delete(col);
      } catch {
        // já removida
      }
    }
  },
);
