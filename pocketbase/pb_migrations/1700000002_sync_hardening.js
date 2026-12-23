/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração aditiva da sincronização — Projeto Bordo (PocketBase v0.25+)
 * - `serverUpdatedAt`: carimbo do servidor usado como cursor, para que o relógio errado de um
 *   aparelho não faça outro deixar de receber alterações.
 * - criação só em nome da própria conta: antes, qualquer conta podia gravar registros com o
 *   `ownerId` de outra pessoa.
 */
migrate(
  (app) => {
    const names = [
      'bordo_profiles', 'trips', 'trip_members', 'destinations', 'day_notes', 'places',
      'itinerary_items', 'reservations', 'documents', 'checklists', 'checklist_items',
      'payment_methods', 'currency_lots', 'expenses', 'track_points', 'steps', 'photos',
    ];
    for (const name of names) {
      const col = app.findCollectionByNameOrId(name);
      if (!col.fields.getByName('serverUpdatedAt')) {
        col.fields.add(
          new Field({ name: 'serverUpdatedAt', type: 'autodate', onCreate: true, onUpdate: true }),
        );
      }
      col.createRule = '@request.auth.id != "" && ownerId = @request.auth.id';
      app.save(col);
    }
  },
);
