import type { MarkdownTableCell } from '../../../lib/markdown';
import { Block } from './Block';

const LABEL_TABLE = 'Table';

interface TableBlockProps {
  header: MarkdownTableCell[];
  rows: MarkdownTableCell[][];
}

/** GFM table as a real table, wrapped in the shared block chrome. */
export function TableBlock({ header, rows }: TableBlockProps) {
  return (
    <Block label={LABEL_TABLE}>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            {header.map((cell, column) => (
              <th
                key={column}
                scope="col"
                className="border bg-muted px-3 py-1.5 text-left font-semibold"
                style={{ textAlign: cell.align ?? undefined }}
                dangerouslySetInnerHTML={{ __html: cell.html }}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="even:bg-muted/30">
              {row.map((cell, column) => (
                <td
                  key={column}
                  className="border px-3 py-1.5 align-top"
                  style={{ textAlign: cell.align ?? undefined }}
                  dangerouslySetInnerHTML={{ __html: cell.html }}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Block>
  );
}
