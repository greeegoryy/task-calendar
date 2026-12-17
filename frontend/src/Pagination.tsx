import { t } from './language';

export const PAGE_SIZE = 20;

type Props = {
  offset: number;
  total: number;
  count: number;
  disabled: boolean;
  onChange: (offset: number) => void;
};

export default function Pagination({ offset, total, count, disabled, onChange }: Props) {
  return (
    <div className="admin-pagination">
      <span>{total ? offset + 1 : 0}–{Math.min(offset + count, total)} {t("of")} {total}</span>
      <div className="admin-pagination-buttons">
        <button type="button" disabled={disabled || offset === 0}
          onClick={() => onChange(Math.max(0, offset - PAGE_SIZE))}>
          {t("← Previous")}
        </button>
        <span>{Math.floor(offset / PAGE_SIZE) + 1} / {Math.max(1, Math.ceil(total / PAGE_SIZE))}</span>
        <button type="button" disabled={disabled || offset + PAGE_SIZE >= total}
          onClick={() => onChange(offset + PAGE_SIZE)}>
          {t("Next →")}
        </button>
      </div>
    </div>
  );
}
