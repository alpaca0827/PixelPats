import { X } from "lucide-react";
import { useState } from "react";
import { ACTIONS, actionLabel, addActionProblem, isBuiltinAction, MAX_ACTIONS, type Action } from "../../lib/types";

interface Props {
  /** 지금 만들 동작. "idle"은 뺄 수 없다. */
  value: Action[];
  /** 다시 넣을 수 있는 기본 동작 후보. */
  choices: Action[];
  onChange: (next: Action[]) => void;
  title?: string;
  hint?: string;
  /** 새 동작 이름 입력칸 아래에 붙일 설명 */
  placeholder?: string;
  /** 실제로 저장될 동작들. `value` 말고 늘 들어가는 동작이 따로 있을 때 넘긴다. */
  existing?: Action[];
}

/** 기본 동작은 기본 순서대로, 사용자 동작은 뒤에 둔다. */
function ordered(list: Action[]): Action[] {
  const unique = [...new Set(list)];
  return [
    ...ACTIONS.map((a) => a.id).filter((id) => unique.includes(id)),
    ...unique.filter((a) => !isBuiltinAction(a)),
  ];
}

/** 만들 동작을 고르고, 빼고, 새 이름의 동작을 더하는 공통 UI. */
export function MotionOptions({ value, choices, onChange, title, hint, placeholder = "새 동작 이름 (예: 춤추기)", existing }: Props) {
  const [name, setName] = useState("");
  const taken = existing ?? value;
  const problem = name.trim() ? addActionProblem(name, taken) : undefined;
  const available = ordered(choices).filter((a) => !value.includes(a));
  const remove = (action: Action) => {
    if (action === "idle") return;
    onChange(value.filter((a) => a !== action));
  };
  const addChoice = (action: Action) => {
    if (action === "idle" || value.includes(action) || taken.length >= MAX_ACTIONS) return;
    onChange(ordered([...value, action]));
  };
  const addCustom = () => {
    if (addActionProblem(name, taken)) return;
    onChange([...value, name.trim()]);
    setName("");
  };

  return (
    <div className="motion-options">
      {title && (
        <span className="motion-options-title">
          {title}
          {hint && <small>{hint}</small>}
        </span>
      )}
      <div className="motion-chips" aria-label={title ?? "고른 동작"}>
        {value.map((action) => (
          <span className="motion-chip" key={action}>
            {actionLabel(action)}
            {action !== "idle" && (
              <button
                type="button" title={`'${actionLabel(action)}' 빼기`} aria-label={`${actionLabel(action)} 빼기`}
                onClick={() => remove(action)}
              >
                <X size={12} />
              </button>
            )}
          </span>
        ))}
      </div>
      <div className="motion-add">
        {available.length > 0 && (
          <select
            aria-label="기본 동작 더하기" value="" disabled={taken.length >= MAX_ACTIONS}
            title={taken.length >= MAX_ACTIONS ? `동작은 ${MAX_ACTIONS}개까지 쓸 수 있습니다.` : undefined}
            onChange={(e) => { addChoice(e.target.value as Action); e.target.value = ""; }}
          >
            <option value="" disabled>기본 동작 더하기…</option>
            {available.map((action) => <option key={action} value={action}>{actionLabel(action)}</option>)}
          </select>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addCustom();
          }}
        >
          <input
            aria-label="새 동작 이름" value={name} placeholder={placeholder}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" disabled={!name.trim() || !!problem}>새 동작 더하기</button>
        </form>
      </div>
      {problem && <small className="field-error">{problem}</small>}
    </div>
  );
}
