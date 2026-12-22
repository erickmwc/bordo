/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração aditiva da Fase 4 — Projeto Bordo (PocketBase v0.25+)
 * Cria as coleções sincronizáveis para captura durante a viagem:
 * - track_points (trilha GPS econômica)
 * - steps (passos detectados automaticamente + notas de diário)
 * - photos (fotos importadas com metadados EXIF + legenda + arquivo opcional)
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

    const collectionsSpec = [
      {
        name: 'track_points',
        extraFields: [{ name: 'tripId', type: 'text' }],
      },
      {
        name: 'steps',
        extraFields: [
          { name: 'tripId', type: 'text' },
          { name: 'date', type: 'text' },
          { name: 'title', type: 'text' },
        ],
      },
      {
        name: 'photos',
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
    for (const name of ['photos', 'steps', 'track_points']) {
      try {
        const col = app.findCollectionByNameOrId(name);
        if (col) app.delete(col);
      } catch {
        // já removida
      }
    }
  },
);
