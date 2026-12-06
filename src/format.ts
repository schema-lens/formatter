import { type DialectOptions, expandPhrases, formatDialect, plsql } from 'sql-formatter';

// the built-in PL/SQL dialect misses some Oracle DDL keywords and data types, which would not get their case changed
const oracle: DialectOptions = {
  ...plsql,
  tokenizerOptions: {
    ...plsql.tokenizerOptions,
    reservedKeywords: [
      ...plsql.tokenizerOptions.reservedKeywords,
      'CONSTRAINT',
      'CONSTRAINTS',
      'FOREIGN',
      'KEY',
      'PRIMARY',
      'REFERENCES',
      'TABLESPACE',
    ],
    reservedDataTypes: [
      ...plsql.tokenizerOptions.reservedDataTypes,
      'BFILE',
      'BINARY_DOUBLE',
      'BINARY_FLOAT',
      'BLOB',
      'BOOLEAN',
      'CLOB',
      'DEC',
      'INTEGER',
      'JSON',
      'NCLOB',
      'NUMERIC',
      'NVARCHAR2',
      'REAL',
      'ROWID',
      'SMALLINT',
      'VECTOR',
    ],
    reservedDataTypePhrases: expandPhrases(['WITH [LOCAL] TIME ZONE']),
  },
};

export const LETTER_CASES = ['preserve', 'upper', 'lower'] as const;
export type LetterCase = (typeof LETTER_CASES)[number];

export interface OracleFormatOptions {
  keywordCase: LetterCase;
  dataTypeCase: LetterCase;
  tabWidth: number;
  useTabs: boolean;
  expressionWidth: number;
  linesBetweenQueries: number;
}

export const DEFAULT_ORACLE_FORMAT_OPTIONS: OracleFormatOptions = {
  keywordCase: 'preserve',
  dataTypeCase: 'preserve',
  tabWidth: 2,
  useTabs: false,
  expressionWidth: 80,
  linesBetweenQueries: 1,
};

export const formatOracleSql = (sql: string, options: Partial<OracleFormatOptions> = {}): string => {
  const formatOptions = { ...DEFAULT_ORACLE_FORMAT_OPTIONS, ...options };

  return formatDialect(sql, {
    ...formatOptions,
    dialect: oracle,
    functionCase: formatOptions.keywordCase,
    identifierCase: 'preserve',
    indentStyle: 'standard',
    logicalOperatorNewline: 'before',
    denseOperators: false,
    newlineBeforeSemicolon: false,
  }).trim();
};
