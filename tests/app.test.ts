import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

describe('formatter API', () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    app = buildApp();
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns 404 for unknown paths', async () => {
    const response = await app.inject({ method: 'GET', url: '/' });
    expect(response.statusCode).toBe(404);
  });

  it.each(['POST', 'PUT', 'DELETE', 'HEAD', 'OPTIONS'] as const)('rejects %s /health', async (method) => {
    const response = await app.inject({ method, url: '/health' });
    expect(response.statusCode).toBe(405);
  });

  it('reports health, including query parameters', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health?probe=1',
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.json()).toEqual({ status: 'UP' });
  });

  it.each(['POST', 'PUT', 'DELETE', 'HEAD', 'OPTIONS'] as const)('rejects %s /licenses', async (method) => {
    const response = await app.inject({ method, url: '/licenses' });
    expect(response.statusCode).toBe(405);
  });

  it('returns dependency licenses', async () => {
    await app.close();
    app = buildApp({ licensesFile: new URL('./fixtures/licenses.json', import.meta.url) });

    const response = await app.inject({ method: 'GET', url: '/licenses' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.json()).toEqual([{ name: 'fastify', version: '5.12.8', licenses: ['MIT'], text: 'MIT License' }]);
  });

  it('returns 404 for dependency licenses when the file is missing', async () => {
    await app.close();
    app = buildApp({ licensesFile: new URL('./fixtures/missing.json', import.meta.url) });

    const response = await app.inject({ method: 'GET', url: '/licenses' });
    expect(response.statusCode).toBe(404);
  });

  it.each(['GET', 'PUT', 'DELETE', 'HEAD', 'OPTIONS'] as const)('rejects %s /oracle', async (method) => {
    const response = await app.inject({ method, url: '/oracle' });
    expect(response.statusCode).toBe(405);
  });

  it.each([undefined, 'text/plain', 'application/json', 'application/sql-invalid'])(
    'rejects unsupported content type %s',
    async (contentType) => {
      const response = await app.inject({
        method: 'POST',
        url: '/oracle',
        payload: 'SELECT 1 FROM dual;',
        headers: contentType ? { 'content-type': contentType } : {},
      });
      expect(response.statusCode).toBe(400);
    }
  );

  it('rejects unparseable SQL', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/oracle',
      headers: { 'content-type': 'application/sql' },
      payload: "SELECT 'unterminated",
    });
    expect(response.statusCode).toBe(400);
  });

  it.each(['application/sql', 'application/sql; charset=utf-8'])('formats UTF-8 SQL with %s', async (contentType) => {
    const response = await app.inject({
      method: 'POST',
      url: '/oracle',
      headers: { 'content-type': contentType },
      payload: "SELECT 'Ísland' FROM dual;",
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('application/sql');
    expect(response.body).toBe("SELECT\n  'Ísland'\nFROM\n  dual;");
  });

  it('applies format options from query parameters', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/oracle',
      query: {
        keywordCase: 'upper',
        dataTypeCase: 'lower',
        tabWidth: '4',
        expressionWidth: '20',
        linesBetweenQueries: '2',
      },
      headers: { 'content-type': 'application/sql' },
      payload: 'create table "T" ("ID" NUMBER(10) not null, "NAME" VARCHAR2(50)); drop table "T";',
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(
      'CREATE TABLE "T" (\n    "ID" number(10) NOT NULL,\n    "NAME" varchar2(50)\n);\n\n\nDROP TABLE "T";'
    );
  });

  it.each([
    {
      keywordCase: 'lower',
      expected:
        'alter table "T"\nadd constraint "FK" foreign key ("A") references "R" ("A");\n\n' +
        'create table "T" (\n  "A" INTEGER,\n  "B" TIMESTAMP(6) WITH TIME ZONE,\n' +
        '  constraint "PK" primary key ("A"),\n  constraint "CK" check (length("A") > 0)\n) tablespace "TS";\n\n' +
        'drop table "T" cascade constraints;',
    },
    {
      keywordCase: 'upper',
      expected:
        'ALTER TABLE "T"\nADD CONSTRAINT "FK" FOREIGN KEY ("A") REFERENCES "R" ("A");\n\n' +
        'CREATE TABLE "T" (\n  "A" INTEGER,\n  "B" TIMESTAMP(6) WITH TIME ZONE,\n' +
        '  CONSTRAINT "PK" PRIMARY KEY ("A"),\n  CONSTRAINT "CK" CHECK (LENGTH("A") > 0)\n) TABLESPACE "TS";\n\n' +
        'DROP TABLE "T" CASCADE CONSTRAINTS;',
    },
  ])('applies $keywordCase keyword case to all Oracle DDL keywords', async ({ keywordCase, expected }) => {
    const response = await app.inject({
      method: 'POST',
      url: '/oracle',
      query: { keywordCase, dataTypeCase: 'upper' },
      headers: { 'content-type': 'application/sql' },
      payload:
        'Alter Table "T" Add Constraint "FK" Foreign Key ("A") References "R" ("A");' +
        'Create Table "T" ("A" Integer, "B" Timestamp(6) With Time Zone, Constraint "PK" Primary Key ("A"), ' +
        'Constraint "CK" Check (Length("A") > 0)) Tablespace "TS";' +
        'Drop Table "T" Cascade Constraints;',
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(expected);
  });

  it('indents with tabs when requested', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/oracle',
      query: { useTabs: 'true', expressionWidth: '20' },
      headers: { 'content-type': 'application/sql' },
      payload: 'CREATE TABLE "T" ("ID" NUMBER(10) NOT NULL, "NAME" VARCHAR2(50));',
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe('CREATE TABLE "T" (\n\t"ID" NUMBER(10) NOT NULL,\n\t"NAME" VARCHAR2(50)\n);');
  });

  it.each<Record<string, string>>([
    { keywordCase: 'title' },
    { dataTypeCase: '' },
    { tabWidth: '0' },
    { tabWidth: 'two' },
    { useTabs: 'maybe' },
    { expressionWidth: '10' },
    { linesBetweenQueries: '6' },
    { identifierCase: 'upper' },
  ])('rejects invalid format options %o', async (query) => {
    const response = await app.inject({
      method: 'POST',
      url: '/oracle',
      query,
      headers: { 'content-type': 'application/sql' },
      payload: 'SELECT 1 FROM dual;',
    });
    expect(response.statusCode).toBe(400);
    expect(response.body).toBe('');
  });

  it('preserves the original Oracle DDL formatting', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/oracle',
      headers: { 'content-type': 'application/sql' },
      payload: fixture('oracle.input.sql'),
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(fixture('oracle.expected.sql').trim());
  });
});
