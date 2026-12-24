import { useCallback, useRef, useState } from "react";
import type { Character } from "../../lib/types";

const LIMIT = 200;
const MERGE_MS = 800;

interface State {
  past: Character[];
  value: Character;
  future: Character[];
  saved: Character;
}

/** 캐릭터 편집 기록. 그림은 해시로만 참조하므로 단계마다 드는 메모리가 작다. */
export function useHistory(initial: Character) {
  const [state, setState] = useState<State>({ past: [], value: initial, future: [], saved: initial });
  // 비동기 작업이 끝난 뒤에도 최신 값을 읽고 고칠 수 있게 ref를 기준으로 삼는다.
  const ref = useRef(state);
  const last = useRef({ key: "", at: 0 });

  const apply = useCallback((next: State) => {
    ref.current = next;
    setState(next);
  }, []);

  /** `merge`가 같은 변경이 이어지면(슬라이더, 글자 입력) 한 단계로 합친다. */
  const update = useCallback(
    (fn: (c: Character) => Character, merge?: string) => {
      const s = ref.current;
      const now = Date.now();
      const joined = !!merge && last.current.key === merge && now - last.current.at < MERGE_MS && s.past.length > 0;
      last.current = { key: merge ?? "", at: now };
      apply({ ...s, past: joined ? s.past : [...s.past, s.value].slice(-LIMIT), value: fn(s.value), future: [] });
    },
    [apply],
  );
  const undo = useCallback(() => {
    const s = ref.current;
    if (!s.past.length) return;
    last.current.key = "";
    apply({ ...s, past: s.past.slice(0, -1), value: s.past[s.past.length - 1], future: [s.value, ...s.future] });
  }, [apply]);
  const redo = useCallback(() => {
    const s = ref.current;
    if (!s.future.length) return;
    last.current.key = "";
    apply({ ...s, past: [...s.past, s.value], value: s.future[0], future: s.future.slice(1) });
  }, [apply]);

  /** 저장이 끝난 값을 기준으로 삼는다. 새 캐릭터라면 발급된 id를 모든 기록에 반영한다. */
  const markSaved = useCallback(
    (sent: Character, stored: Character) => {
      const s = ref.current;
      const stamp = (c: Character): Character =>
        c === sent ? stored : { ...c, id: stored.id, createdAt: stored.createdAt };
      last.current.key = "";
      apply({ past: s.past.map(stamp), value: stamp(s.value), future: s.future.map(stamp), saved: stored });
    },
    [apply],
  );

  return {
    value: state.value,
    saved: state.saved,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    current: useCallback(() => ref.current.value, []),
    update, undo, redo, markSaved,
  };
}
