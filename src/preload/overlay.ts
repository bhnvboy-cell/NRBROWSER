import { contextBridge, ipcRenderer } from 'electron';
import type { NoteItem, PaletteItem } from '../shared/types';

const overlayApi = {
  getNotes: (): Promise<NoteItem[]> => ipcRenderer.invoke('overlay:notes:get'),
  createNote: (): Promise<NoteItem> => ipcRenderer.invoke('overlay:notes:create'),
  updateNote: (id: number, title: string, content: string): Promise<void> =>
    ipcRenderer.invoke('overlay:notes:update', id, title, content),
  deleteNote: (id: number): Promise<void> => ipcRenderer.invoke('overlay:notes:delete', id),
  getActivePageInfo: (): Promise<{ title: string; url: string }> => ipcRenderer.invoke('overlay:active-page'),
  closeNotes: (): Promise<void> => ipcRenderer.invoke('overlay:notes:close'),

  queryPalette: (query: string): Promise<PaletteItem[]> => ipcRenderer.invoke('overlay:palette:query', query),
  runPaletteItem: (item: PaletteItem): Promise<void> => ipcRenderer.invoke('overlay:palette:run', item),
  closePalette: (): Promise<void> => ipcRenderer.invoke('overlay:palette:close'),
};

contextBridge.exposeInMainWorld('nrOverlay', overlayApi);
