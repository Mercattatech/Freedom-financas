import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, Select } from '../../components/ui';

export default function PaginationBar({ pagination, onPageChange, onLimitChange }) {
  if (!pagination) return null;
  const { page = 1, limit = 25, total = 0, pages = 1 } = pagination;
  if (total === 0) return null;

  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[var(--line)] bg-[var(--paper)]/40 text-xs text-[var(--ink-2)]">
      <span>
        Exibindo <b className="num">{from}</b>–<b className="num">{to}</b> de <b className="num">{total}</b> registros
      </span>
      <div className="flex flex-wrap items-center gap-2">
        {onLimitChange && (
          <Select
            aria-label="Itens por página"
            value={limit}
            onChange={(e) => onLimitChange(Number(e.target.value))}
            className="h-8 w-[108px] text-xs"
          >
            <option value={10}>10 / pág</option>
            <option value={25}>25 / pág</option>
            <option value={50}>50 / pág</option>
            <option value={100}>100 / pág</option>
          </Select>
        )}
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="secondary"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label="Página anterior"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Anterior
          </Button>
          <span className="px-2 num font-semibold">
            Pág. {page} de {pages}
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={page >= pages}
            onClick={() => onPageChange(page + 1)}
            aria-label="Próxima página"
          >
            Próxima <ChevronRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
