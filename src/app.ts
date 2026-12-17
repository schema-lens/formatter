import { readFile } from 'node:fs/promises';
import Fastify from 'fastify';
import { formatOracleSql, LETTER_CASES, type OracleFormatOptions } from './format.ts';

const ORACLE_FORMAT_OPTIONS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    keywordCase: { type: 'string', enum: LETTER_CASES },
    dataTypeCase: { type: 'string', enum: LETTER_CASES },
    tabWidth: { type: 'integer', minimum: 1, maximum: 8 },
    useTabs: { type: 'boolean' },
    expressionWidth: { type: 'integer', minimum: 20, maximum: 500 },
    linesBetweenQueries: { type: 'integer', minimum: 0, maximum: 5 },
  },
};

const LICENSES_FILE = new URL('../licenses.json', import.meta.url);

export const buildApp = ({ logger = false, licensesFile = LICENSES_FILE } = {}) => {
  const app = Fastify({
    logger,
    exposeHeadRoutes: false,
    ajv: { customOptions: { removeAdditional: false } },
  });

  app.addContentTypeParser('application/sql', { parseAs: 'string' }, (_request, body, done) => {
    done(null, body);
  });

  app.all(
    '/health',
    {
      onRequest: async (request, reply) => {
        if (request.method !== 'GET') {
          return reply.code(405).send();
        }
      },
    },
    async (_request, reply) => {
      return reply.type('application/json').send({ status: 'UP' });
    }
  );

  app.all(
    '/licenses',
    {
      onRequest: async (request, reply) => {
        if (request.method !== 'GET') {
          return reply.code(405).send();
        }
      },
    },
    async (_request, reply) => {
      try {
        return reply.type('application/json').send(await readFile(licensesFile));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          return reply.code(404).send();
        }
        throw error;
      }
    }
  );

  app.all<{ Body: string; Querystring: Partial<OracleFormatOptions> }>(
    '/oracle',
    {
      schema: { querystring: ORACLE_FORMAT_OPTIONS_SCHEMA },
      attachValidation: true,
      onRequest: async (request, reply) => {
        if (request.method !== 'POST') {
          return reply.code(405).send();
        }
        const contentType = request.headers['content-type'];
        if (contentType !== 'application/sql' && !contentType?.startsWith('application/sql;')) {
          return reply.code(400).send();
        }
      },
    },
    async (request, reply) => {
      if (request.validationError) {
        return reply.code(400).send();
      }

      try {
        const sql = formatOracleSql(request.body ?? '', request.query);
        return reply.type('application/sql').send(Buffer.from(sql));
      } catch {
        return reply.code(400).send();
      }
    }
  );

  app.setNotFoundHandler((_request, reply) => reply.code(404).send());
  return app;
};
