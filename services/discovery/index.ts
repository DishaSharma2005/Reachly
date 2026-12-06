/**
 * Discovery orchestration module.
 * Coordinates startup discovery jobs, CSV imports, and public source connectors.
 */

export {
  CsvFormatError,
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
  SUPPORTED_CSV_COLUMNS,
  parseCsvMatrix,
  parseStartupCsvRecords,
  type CsvImportRowError,
  type CsvImportSummary,
  type ImportCsvOptions,
  type RunCsvJobInput,
  type RunCsvJobResult,
} from "./csv-importer-core";

export type {
  ConnectorDiscoveryRowError,
  RunConnectorDiscoveryInput,
  RunConnectorDiscoveryResult,
} from "./connector-runner-core";
