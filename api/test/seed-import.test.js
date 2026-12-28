import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Op } from 'sequelize';
import { sequelize } from '../src/db/sequelize.js';
import { importSeed } from '../src/db/seed/importer.js';
import models from '../src/models/index.js';
import { migrateFresh } from './helpers/database.js';

const { CatalogItem, Office } = models;

describe('importador de datos iniciales', () => {
  beforeEach(async () => {
    await migrateFresh();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  it('importa 4 ítems y 2 oficinas sin duplicar al ejecutarse dos veces', async () => {
    const first = await importSeed();
    expect(first).toEqual({
      catalog: { inserted: 4, total: 4 },
      offices: { inserted: 2, total: 2 },
    });

    const second = await importSeed();
    expect(second).toEqual({
      catalog: { inserted: 0, total: 4 },
      offices: { inserted: 0, total: 2 },
    });

    expect(await CatalogItem.count()).toBe(4);
    expect(await Office.count()).toBe(2);

    const [duplicateCatalog] = await sequelize.query(
      `SELECT lista, fila_origen, COUNT(*) AS total
       FROM catalog_items
       GROUP BY lista, fila_origen
       HAVING total > 1`,
    );
    expect(duplicateCatalog).toHaveLength(0);

    const [duplicateOffices] = await sequelize.query(
      `SELECT codigo, nombre, ciudad, COUNT(*) AS total
       FROM offices
       GROUP BY codigo, nombre, ciudad
       HAVING total > 1`,
    );
    expect(duplicateOffices).toHaveLength(0);

    const [countsByList] = await sequelize.query(
      `SELECT lista, COUNT(*) AS total
       FROM catalog_items
       GROUP BY lista
       ORDER BY lista`,
    );
    expect(
      Object.fromEntries(countsByList.map((row) => [row.lista, Number(row.total)])),
    ).toEqual({ civil: 1, electrico: 1, locativo: 2 });

    const quotedDescription = await CatalogItem.findOne({
      where: { lista: 'civil', fila_origen: 2 },
    });
    expect(quotedDescription.descripcion).toContain('ACTIVIDAD FICTICIA DE PRUEBA');

    expect(await CatalogItem.findOne({ where: { lista: 'civil', fila_origen: 323 } })).toBeNull();
  });

  it('preserva cambios, desactivaciones y registros creados en la aplicación', async () => {
    await importSeed();

    const item = await CatalogItem.findOne({ where: { lista: 'civil', fila_origen: 1 } });
    expect(item.precio_referencia).toBe('1111.11');

    await item.update({
      descripcion: 'Descripción editada en la aplicación',
      capitulo: 'Capítulo editado',
      unidad: 'M3',
      precio_referencia: '999999.99',
      activo: false,
    });

    const customItem = await CatalogItem.create({
      lista: null,
      fila_origen: null,
      capitulo: 'Propio',
      descripcion: 'Ítem creado en la aplicación',
      unidad: 'UN',
      precio_referencia: '123.45',
    });

    const customOffice = await Office.create({
      codigo: '999',
      nombre: 'Oficina nueva',
      ciudad: 'Ciudad Ficticia',
    });

    const result = await importSeed();
    expect(result).toEqual({
      catalog: { inserted: 0, total: 5 },
      offices: { inserted: 0, total: 65 },
    });

    const reloaded = await CatalogItem.findByPk(item.id);
    expect(reloaded.descripcion).toBe('Descripción editada en la aplicación');
    expect(reloaded.capitulo).toBe('Capítulo editado');
    expect(reloaded.unidad).toBe('M3');
    expect(reloaded.precio_referencia).toBe('999999.99');
    expect(reloaded.activo).toBe(false);

    expect(await CatalogItem.findByPk(customItem.id)).not.toBeNull();
    expect(await Office.findByPk(customOffice.id)).not.toBeNull();
  });

  it('guarda los precios con decimales exactos', async () => {
    await importSeed();

    const [priceColumns] = await sequelize.query(
      `SELECT DATA_TYPE, NUMERIC_PRECISION, NUMERIC_SCALE
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'catalog_items'
         AND COLUMN_NAME = 'precio_referencia'`,
    );
    expect(priceColumns).toHaveLength(1);
    expect(priceColumns[0].DATA_TYPE).toBe('decimal');
    expect(Number(priceColumns[0].NUMERIC_PRECISION)).toBe(14);
    expect(Number(priceColumns[0].NUMERIC_SCALE)).toBe(2);

    const examples = [
      { lista: 'civil', fila_origen: 1, precio: '1111.11' },
      { lista: 'civil', fila_origen: 2, precio: '2222.22' },
      { lista: 'electrico', fila_origen: 119, precio: '3333.33' },
    ];

    for (const example of examples) {
      const item = await CatalogItem.findOne({
        where: { lista: example.lista, fila_origen: example.fila_origen },
        raw: true,
      });
      expect(item.precio_referencia).toBe(example.precio);
    }

    const [maxRows] = await sequelize.query(
      `SELECT MAX(precio_referencia) AS max_precio FROM catalog_items`,
    );
    expect(maxRows[0].max_precio).toBe('9999.99');
  });

  it('busca sin distinguir tildes ni mayúsculas con utf8mb4_0900_ai_ci', async () => {
    await importSeed();

    const [columns] = await sequelize.query(
      `SELECT COLLATION_NAME
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'catalog_items'
         AND COLUMN_NAME = 'descripcion'`,
    );
    expect(columns[0].COLLATION_NAME).toBe('utf8mb4_0900_ai_ci');

    const exact = await CatalogItem.findOne({
      where: { descripcion: 'actividad ficticia uno' },
    });
    expect(exact).not.toBeNull();
    expect(exact.descripcion).toBe('ACTIVIDAD FICTICIA UNO');

    const likeSearch = await CatalogItem.findAll({
      where: { descripcion: { [Op.like]: 'actividad ficticia%' } },
      attributes: ['descripcion'],
    });
    expect(likeSearch.map((item) => item.descripcion)).toContain('ACTIVIDAD FICTICIA UNO');

    const office = await Office.findOne({
      where: { nombre: 'oficina ficticia norte' },
    });
    expect(office).not.toBeNull();
    expect(office.nombre).toBe('Oficina Ficticia Norte');
  });
});
