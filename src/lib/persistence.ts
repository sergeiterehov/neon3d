import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { STORAGE_KEY } from './defaults';

let timer: number | undefined;
let started = false;

function saveNow(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(useProjectStore.getState().doc));
    useUIStore.getState().setSavedAt(Date.now());
  } catch {
    // localStorage can be full or unavailable; autosave is best effort
  }
}

export function startPersistence(): () => void {
  if (started) return () => undefined;
  started = true;
  const unsubscribe = useProjectStore.subscribe((state, previous) => {
    if (state.doc === previous.doc) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(saveNow, 500);
  });
  const onUnload = () => {
    window.clearTimeout(timer);
    saveNow();
  };
  window.addEventListener('beforeunload', onUnload);
  return () => {
    unsubscribe();
    window.removeEventListener('beforeunload', onUnload);
    started = false;
  };
}
