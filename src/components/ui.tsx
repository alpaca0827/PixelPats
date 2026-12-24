import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

interface Confirm {
  title: string;
  body: string;
  action: string;
  danger?: boolean;
}

interface Ui {
  toast: (message: string, kind?: "info" | "error") => void;
  confirm: (c: Confirm) => Promise<boolean>;
  /** 실패하면 오류를 알리고 undefined를 돌려준다. */
  attempt: <T>(work: Promise<T>) => Promise<T | undefined>;
}

const Context = createContext<Ui>(null!);
export const useUi = () => useContext(Context);

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string; kind: string }[]>([]);
  const [asking, setAsking] = useState<Confirm & { resolve: (v: boolean) => void }>();
  const next = useRef(0);

  const toast = useCallback((message: string, kind: "info" | "error" = "info") => {
    const id = next.current++;
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 7000 : 3000);
  }, []);
  const confirm = useCallback(
    (c: Confirm) => new Promise<boolean>((resolve) => setAsking({ ...c, resolve })),
    [],
  );
  const attempt = useCallback(
    async <T,>(work: Promise<T>) => {
      try {
        return await work;
      } catch (e) {
        toast(e instanceof Error ? e.message : String(e), "error");
        return undefined;
      }
    },
    [toast],
  );
  const [ui] = useState<Ui>({ toast, confirm, attempt });
  const answer = (v: boolean) => {
    asking?.resolve(v);
    setAsking(undefined);
  };

  return (
    <Context.Provider value={ui}>
      {children}
      {asking && (
        <Modal title={asking.title} onClose={() => answer(false)}>
          <p className="muted">{asking.body}</p>
          <div className="modal-actions">
            <button autoFocus onClick={() => answer(false)}>취소</button>
            <button className={asking.danger ? "danger" : "primary"} onClick={() => answer(true)}>
              {asking.action}
            </button>
          </div>
        </Modal>
      )}
      <div className="toasts" role="status">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>{t.message}</div>
        ))}
      </div>
    </Context.Provider>
  );
}

export function Modal({ title, className, children, onClose }: { title: string; className?: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className={className} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}

export function Toggle(props: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="row toggle">
      <span>
        {props.label}
        {props.hint && <small>{props.hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={props.value} onChange={(e) => props.onChange(e.target.checked)} />
    </label>
  );
}

export function Slider(props: {
  label: string; hint?: string; value: number; min: number; max: number; step: number;
  format?: (v: number) => string; onChange: (v: number) => void;
}) {
  return (
    <label className="row slider">
      <span>
        {props.label}
        {props.hint && <small>{props.hint}</small>}
      </span>
      <input
        type="range" min={props.min} max={props.max} step={props.step} value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
      <output>{props.format ? props.format(props.value) : props.value}</output>
    </label>
  );
}

/** 입력 중에는 자유롭게 고치고, 포커스를 잃거나 Enter를 누를 때 범위에 맞춰 반영한다. */
export function NumberField(props: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void;
}) {
  const [text, setText] = useState(String(props.value));
  useEffect(() => setText(String(props.value)), [props.value]);
  const commit = () => {
    const n = Number(text);
    const v = text.trim() && Number.isFinite(n) ? Math.min(props.max, Math.max(props.min, Math.round(n))) : props.value;
    setText(String(v));
    if (v !== props.value) props.onChange(v);
  };
  return (
    <label className="number">
      <span>{props.label}</span>
      <input
        inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
    </label>
  );
}
