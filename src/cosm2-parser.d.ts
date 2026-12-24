// Types for the vendored canonical COSM/2 parser (https://cosmic.customer0.dev/cosm2-parser.js).
// Keep cosm2-parser.js byte-identical to upstream; src/cosm.test.ts pins its hash.
export interface CosmNode {
  type: 'col' | 'row' | 'win' | 'h' | 't' | 'm' | 'tgl' | 'btn';
  id?: string;
  title?: string;
  size?: string;
  text?: string;
  label?: string;
  value?: string;
  on?: boolean;
  variant?: 'primary' | 'danger' | 'secondary' | 'ghost';
  children?: CosmNode[];
}
/** Throws SyntaxError on any malformed input. */
export function parseCOSM(source: string): { v: 1; root: CosmNode };
