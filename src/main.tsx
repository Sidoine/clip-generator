import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AudioLines, Clapperboard, Film, FolderOpen, Music2, Plus, RefreshCw,
  Upload, UserRound, WandSparkles, Trash2, Bot, Settings, CheckCircle2, AlertTriangle,
} from 'lucide-react';
import './style.css';
import './video.css';
import './setup.css';
import { formatTime as fmt } from './time';

type Scene = {
  id: string;
  start: number;
  end: number;
  title: string;
  description: string;
  lyrics: string;
  image_prompt: string;
  video_prompt: string;
  status: string;
  video_url?: string;
  image_url?: string;
  chain_from_previous?: boolean;
  comfy_prompt_id?: string;
  comfy_workflow?: string;
  comfy_outputs?: any[];
  generation_error?: string;
  video_chain?: { status?: string; end_image_url?: string; auto_chained_from?: string };
};
type Project = {
  id: string;
  title: string;
  description?: string;
  audio_url: string | null;
  duration: number | null;
  lyrics?: string;
  music_style?: string;
  music_bpm?: number;
  song_duration?: number;
  transcript: any[];
  characters: any[];
  scenes: Scene[];
  settings: any;
  updated_at?: string;
};
type PlanGroup = {
  key: string;
  title: string;
  start: number;
  end: number;
  firstIndex: number;
  lastIndex: number;
  scenes: Scene[];
};

const MAX_PLAN_DURATION_SECONDS = 15;

function groupPlans(scenes: Scene[]): PlanGroup[] {
  return scenes.map((scene, index) => ({
    key: `scene:${scene.id}`,
    title: scene.title.replace(/^Plan\s+\d+\s*[·-]\s*/i, ''),
    start: scene.start,
    end: scene.end,
    firstIndex: index,
    lastIndex: index,
    scenes: [scene],
  }));
}

function projectCover(project: Project): string | undefined {
  return project.scenes?.find(scene => scene.image_url)?.image_url
    || project.characters?.find(character => character.reference_url || character.reference_image)?.reference_url
    || project.characters?.find(character => character.reference_image)?.reference_image;
}

function initialProjectTab(project: Project): string {
  if (!project.lyrics?.trim()) return 'lyrics';
  if (!project.audio_url) return 'song';
  return 'transcript';
}

type StyledSelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;
function StyledSelect({ className = '', ...props }: StyledSelectProps) {
  return <select {...props} className={`select-control ${className}`.trim()} />;
}

const routeTabs: Record<string, string> = {
  project: 'project', lyrics: 'lyrics', song: 'song', plans: 'transcript', video: 'video',
};
const projectTabs = [
  { key: 'project', label: 'Projet', Icon: FolderOpen },
  { key: 'lyrics', label: 'Paroles', Icon: AudioLines },
  { key: 'song', label: 'Chanson', Icon: Music2 },
  { key: 'transcript', label: 'Plans', Icon: Clapperboard },
  { key: 'video', label: 'Vidéo', Icon: Film },
];
const tabRoutes: Record<string, string> = Object.fromEntries(Object.entries(routeTabs).map(([slug, tab]) => [tab, slug]));

function readAppRoute(pathname: string) {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'settings') return { page: 'settings', projectId: '', tab: 'settings' };
  if (parts[0] !== 'projects') return { page: '', projectId: '', tab: '' };
  if (!parts[1]) return { page: 'projects', projectId: '', tab: 'projects' };
  let projectId = parts[1];
  try { projectId = decodeURIComponent(projectId); } catch { /* Keep the raw path segment. */ }
  return { page: 'project', projectId, tab: routeTabs[parts[2] || ''] || '' };
}

function appRoutePath(projectId: string | undefined, tab: string) {
  if (tab === 'settings') return '/settings';
  if (tab === 'projects' || !projectId) return '/projects';
  return `/projects/${encodeURIComponent(projectId)}/${tabRoutes[tab] || 'plans'}`;
}

const api = '/api';
const activeProjectKey = 'frameforge.activeProjectId';
const pixelsPerSecond = 20;

function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [p, setP] = useState<Project | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [comfy, setComfy] = useState<any>(null);
  const [tab, setTab] = useState(() => readAppRoute(window.location.pathname).tab || 'transcript');
  const [message, setMessage] = useState('');
  const [cutIndex, setCutIndex] = useState(0);
  const [draggingCut, setDraggingCut] = useState<number | null>(null);
  const [selectedSceneId, setSelectedSceneId] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [deletingProjectId, setDeletingProjectId] = useState('');
  const [createTitle, setCreateTitle] = useState('');
  const [createTheme, setCreateTheme] = useState('');
  const [createError, setCreateError] = useState('');
  const [projectTitleDraft, setProjectTitleDraft] = useState('');
  const [projectDescriptionDraft, setProjectDescriptionDraft] = useState('');
  const [projectInfoDirty, setProjectInfoDirty] = useState(false);
  const [savingProjectInfo, setSavingProjectInfo] = useState(false);
  const [uploadingCharacterReferences, setUploadingCharacterReferences] = useState(false);
  const [addingCharacter, setAddingCharacter] = useState(false);
  const [newCharacterName, setNewCharacterName] = useState('');
  const [newCharacterDescription, setNewCharacterDescription] = useState('');
  const [generatingCharacterId, setGeneratingCharacterId] = useState('');
  const [characterToDelete, setCharacterToDelete] = useState<any>(null);
  const [deletingCharacterId, setDeletingCharacterId] = useState('');
  const [graphicStyle, setGraphicStyle] = useState('');
  const [savingStyle, setSavingStyle] = useState(false);
  const [startingReferences, setStartingReferences] = useState(false);
  const [startingCodexTask, setStartingCodexTask] = useState(false);
  const [imageProvider, setImageProvider] = useState<'krea2' | 'imagegen'>('krea2');
  const [appConfig, setAppConfig] = useState<any>({ comfyui_url:'http://127.0.0.1:8188', comfy_cli_path:'', ffmpeg_path:'', whisper_model:'small', whisper_device:'cuda', image_provider:'krea2' });
  const [diagnostics, setDiagnostics] = useState<any>(null);
  const [checkingSetup, setCheckingSetup] = useState(false);
  const [repairingSetup, setRepairingSetup] = useState(false);
  const [savingAppConfig, setSavingAppConfig] = useState(false);
  const [setupState, setSetupState] = useState<any>(null);
  const [lyricsDraft, setLyricsDraft] = useState('');
  const [musicStyleDraft, setMusicStyleDraft] = useState('');
  const [musicBpmDraft, setMusicBpmDraft] = useState('120');
  const [songDurationDraft, setSongDurationDraft] = useState('120');
  const [songFieldsDirty, setSongFieldsDirty] = useState(false);
  const [savingSongFields, setSavingSongFields] = useState(false);
  const [startingSong, setStartingSong] = useState(false);
  const [generatingPlanKey, setGeneratingPlanKey] = useState('');
  const [exportingVideo, setExportingVideo] = useState(false);

  function navigateTab(nextTab: string, projectId: string | undefined = p?.id, replace = false) {
    setTab(nextTab);
    const path = appRoutePath(projectId, nextTab);
    if (window.location.pathname !== path) {
      window.history[replace ? 'replaceState' : 'pushState']({}, '', path);
    }
  }

  function updateProjectInList(project: Project) {
    setProjects(current => [project, ...current.filter(x => x.id !== project.id)]
      .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || '')));
  }

  async function load(preferredId?: string) {
    setLoadingProjects(true);
    try {
      const response = await fetch(`${api}/projects`);
      if (!response.ok) throw new Error('Impossible de charger les projets');
      const rows: Project[] = await response.json();
      setProjects(rows);
      const route = readAppRoute(window.location.pathname);
      const savedId = preferredId || route.projectId || localStorage.getItem(activeProjectKey) || '';
      const selected = rows.find(row => row.id === savedId) || rows[0] || null;
      setP(selected);
      setDirty(false);
      const selectedTab = route.page === 'settings' ? 'settings'
        : route.page === 'projects' ? 'projects'
        : selected && route.projectId === selected.id && route.tab ? route.tab
        : selected ? initialProjectTab(selected) : 'projects';
      navigateTab(selectedTab, selected?.id, true);
      if (selected) localStorage.setItem(activeProjectKey, selected.id);
      else localStorage.removeItem(activeProjectKey);
      return selected;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Erreur de chargement');
      return null;
    } finally {
      setLoadingProjects(false);
    }
  }

  useEffect(() => {
    void load();
    fetch(`${api}/config`).then(response => response.json()).then((value:any) => { setAppConfig(value); setImageProvider(value.image_provider === 'imagegen' ? 'imagegen' : 'krea2'); }).catch(() => undefined);
    fetch(`${api}/comfy/status`)
      .then(response => response.json())
      .then(setComfy)
      .catch(() => setComfy({ connected: false }));
  }, []);

  useEffect(() => {
    let active = true;
    const handlePopState = async () => {
      const route = readAppRoute(window.location.pathname);
      if (route.page === 'projects') {
        setTab('projects');
        return;
      }
      if (route.page === 'settings') { setTab('settings'); return; }
      if (!route.projectId) {
        const selected = p || projects[0];
        if (!selected) { setTab('projects'); return; }
        setP(selected);
        localStorage.setItem(activeProjectKey, selected.id);
        navigateTab(route.tab || initialProjectTab(selected), selected.id, true);
        return;
      }
      try {
        const project = route.projectId === p?.id ? p : await fetch(`${api}/projects/${route.projectId}`).then(async response => {
          const body = await response.json();
          if (!response.ok) throw new Error(body.detail || 'Projet introuvable');
          return body as Project;
        });
        if (!active) return;
        setP(project);
        setDirty(false);
        localStorage.setItem(activeProjectKey, project.id);
        navigateTab(route.tab || initialProjectTab(project), project.id, true);
      } catch (error) {
        if (!active) return;
        setMessage(error instanceof Error ? error.message : 'Impossible d’ouvrir ce projet');
        navigateTab('projects', undefined, true);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => { active = false; window.removeEventListener('popstate', handlePopState); };
  }, [p?.id, projects]);

  useEffect(() => {
    setCutIndex(0);
  }, [p?.id]);

  useEffect(() => {
    setProjectTitleDraft(String(p?.title || ''));
    setProjectDescriptionDraft(String(p?.description || ''));
    setProjectInfoDirty(false);
    setGraphicStyle(String(p?.settings?.graphic_style || ''));
    setLyricsDraft(String(p?.lyrics || ''));
    setMusicStyleDraft(String(p?.music_style || ''));
    setMusicBpmDraft(String(p?.music_bpm || 120));
    setSongDurationDraft(String(p?.song_duration || 120));
    setSongFieldsDirty(false);
  }, [p?.id]);

  useEffect(() => {
    if (!p?.id || !['queued', 'running'].includes(p.settings?.reference_generation?.status)) return;
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch(`${api}/projects/${p.id}/references/status`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.detail || 'Suivi de génération indisponible');
        if (result.project) {
          setP(current => current?.id === result.project.id ? result.project : current);
          updateProjectInList(result.project);
        }
        if (result.status === 'complete' || result.status === 'error') {
          setMessage(result.status === 'complete' ? 'Images de référence générées' : 'Génération terminée avec des erreurs · consultez les détails');
        }
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Suivi ComfyUI indisponible');
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [p?.id, p?.settings?.reference_generation?.status]);

  const activeCharacterJobs = (p?.characters || []).filter((character:any) => ['queued','running'].includes(character.reference_generation?.status));
  useEffect(() => {
    if (!p?.id || !activeCharacterJobs.length) return;
    const timer = window.setInterval(async () => {
      const results = await Promise.all(activeCharacterJobs.map(async (character:any) => {
        try {
          const response = await fetch(`${api}/projects/${p.id}/characters/${character.id}/reference/status`);
          const result = await response.json();
          return response.ok ? result : null;
        } catch { return null; }
      }));
      const latest = results.find((result:any) => result?.project)?.project;
      if (latest) {
        setP(current => current?.id === latest.id ? latest : current);
        updateProjectInList(latest);
        if (latest.characters.every((character:any) => !['queued','running'].includes(character.reference_generation?.status))) {
          setMessage(latest.characters.some((character:any) => character.reference_generation?.status === 'error') ? 'Une référence de personnage n’a pas pu être créée.' : 'Référence de personnage créée avec Krea2.');
        }
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [p?.id, activeCharacterJobs.map((character:any) => `${character.id}:${character.reference_generation?.status}`).join('|')]);

  useEffect(() => {
    if (!p?.id || !['queued', 'running'].includes(p.settings?.song_generation?.status)) return;
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch(`${api}/projects/${p.id}/song/status`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.detail || 'Suivi de la génération musicale indisponible');
        if (result.project) {
          setP(current => current?.id === result.project.id ? result.project : current);
          updateProjectInList(result.project);
        }
        if (result.status === 'complete') setMessage('Chanson générée avec ACE-Step 1.5');
        if (result.status === 'error') setMessage(result.error || 'Échec de la génération musicale');
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Suivi ComfyUI indisponible');
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [p?.id, p?.settings?.song_generation?.status]);

  useEffect(() => {
    if (!p?.id || p.settings?.video_export?.status !== 'running') return;
    let checking = false;
    const timer = window.setInterval(async () => {
      if (checking) return;
      checking = true;
      try {
        const response = await fetch(`${api}/projects/${p.id}/export/status`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.detail || 'Suivi de l’export impossible');
        setP(current => {
          if (!current || current.id !== p.id) return current;
          const updated = { ...current, settings: { ...current.settings, video_export: result } };
          updateProjectInList(updated);
          return updated;
        });
        if (result.status === 'complete') setMessage('Export MP4 terminé · la vidéo est prête ci-dessous');
        if (result.status === 'error') setMessage(result.error || 'Échec de l’export vidéo');
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Suivi de l’export impossible');
      } finally { checking = false; }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [p?.id, p?.settings?.video_export?.status]);

  const activeVideoJobs = (p?.scenes || []).filter(scene => scene.comfy_prompt_id && (['queued', 'running'].includes(scene.status) || (scene.status === 'complete' && !scene.video_url)));
  useEffect(() => {
    if (!p?.id || !activeVideoJobs.length) return;
    const timer = window.setInterval(async () => {
      const results = await Promise.all(activeVideoJobs.map(async scene => {
        try {
          const response = await fetch(`${api}/projects/${p.id}/scenes/${scene.id}/status`);
          const result = await response.json();
          if (!response.ok) return null;
          return { id: scene.id, status: result.status, video_url: result.preview_url || undefined, prompt_id: result.prompt_id, video_chain: result.video_chain };
        } catch { return null; }
      }));
      const updates = results.filter(Boolean) as { id: string; status: string; video_url?: string; prompt_id?: string; video_chain?: Scene['video_chain'] }[];
      if (!updates.length) return;
      setP(current => {
        if (!current || current.id !== p.id) return current;
        const next = { ...current, scenes: current.scenes.map(scene => {
          const update = updates.find(item => item.id === scene.id);
          return update ? { ...scene, status: update.status, video_url: update.video_url || scene.video_url, comfy_prompt_id: update.prompt_id || scene.comfy_prompt_id, video_chain: update.video_chain || scene.video_chain } : scene;
        }) };
        updateProjectInList(next);
        if (updates.some(item => item.status === 'complete')) setMessage('Vidéo de plan générée');
        return next;
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [p?.id, activeVideoJobs.map(scene => `${scene.id}:${scene.status}:${scene.comfy_prompt_id}`).join('|')]);

  useEffect(() => {
    if (!['transcript', 'lyrics', 'song', 'video'].includes(tab) || !p?.id || dirty || songFieldsDirty) return;
    let checking = false;
    const timer = window.setInterval(async () => {
      if (checking || busy) return;
      checking = true;
      try {
        const response = await fetch(`${api}/projects/${p.id}`);
        const latest = await response.json();
        if (response.ok && (latest.updated_at !== p.updated_at || JSON.stringify(latest.scenes) !== JSON.stringify(p.scenes))) {
          setP(current => current?.id === latest.id ? latest : current);
          updateProjectInList(latest);
          setGraphicStyle(String(latest.settings?.graphic_style || ''));
          setLyricsDraft(String(latest.lyrics || ''));
          setMusicStyleDraft(String(latest.music_style || ''));
          setMusicBpmDraft(String(latest.music_bpm || 120));
          setSongDurationDraft(String(latest.song_duration || 120));
          setMessage('Projet rechargé après sa mise à jour par Codex');
        }
      } catch { /* Leave the editor usable if the local API briefly restarts. */ }
      finally { checking = false; }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [tab, p?.id, p?.updated_at, dirty, songFieldsDirty, busy]);

  async function save(scenes: Scene[], project: Project | null = p, silent = false) {
    if (!project) return false;
    setBusy(true);
    try {
      const response = await fetch(`${api}/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenes }),
      });
      const updated: Project = await response.json();
      if (!response.ok) throw new Error((updated as any).detail || 'Sauvegarde impossible');
      updateProjectInList(updated);
      setP(current => current?.id === updated.id ? updated : current);
      setDirty(false);
      if (!silent) setMessage('Storyboard sauvegardé');
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Sauvegarde impossible');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveProjectInfo(field?: 'title' | 'description') {
    if (!p) return false;
    const title = projectTitleDraft.trim();
    if (!title) { setMessage('Le titre du projet ne peut pas être vide.'); return false; }
    const body = field === 'title' ? { title } : field === 'description' ? { description: projectDescriptionDraft.trim() } : { title, description: projectDescriptionDraft.trim() };
    setSavingProjectInfo(true);
    try {
      const response = await fetch(`${api}/projects/${p.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const updated: Project = await response.json();
      if (!response.ok) throw new Error((updated as any).detail || 'Enregistrement des informations impossible');
      setP(current => current?.id === updated.id ? { ...current, ...updated } : current);
      updateProjectInList(updated);
      if (!field || field === 'title') setProjectTitleDraft(updated.title);
      if (!field || field === 'description') setProjectDescriptionDraft(updated.description || '');
      setProjectInfoDirty(field === 'title'
        ? projectDescriptionDraft.trim() !== (p.description || '')
        : field === 'description'
          ? title !== p.title
          : false);
      setMessage('Informations du projet enregistrées');
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Enregistrement impossible');
      return false;
    } finally { setSavingProjectInfo(false); }
  }

  async function selectProject(id: string) {
    if (!id || id === p?.id || busy) return;
    if (projectInfoDirty && !(await saveProjectInfo())) return;
    if (dirty && p && !(await save(p.scenes, p))) return;
    setBusy(true);
    try {
      const response = await fetch(`${api}/projects/${id}`);
      const project = await response.json();
      if (!response.ok) throw new Error(project.detail || 'Impossible d’ouvrir ce projet');
      setP(project);
      setDirty(false);
      localStorage.setItem(activeProjectKey, project.id);
      navigateTab(initialProjectTab(project), project.id);
      setMessage(`Projet « ${project.title} » ouvert`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Ouverture impossible');
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    if (projectInfoDirty && !(await saveProjectInfo())) return;
    if (dirty && p && !(await save(p.scenes, p))) return;
    await load(p?.id);
  }

  async function deleteProject(project: Project) {
    if (deletingProjectId) return;
    setDeletingProjectId(project.id);
    try {
      const response = await fetch(`${api}/projects/${project.id}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Suppression impossible');
      const remaining = projects.filter(item => item.id !== project.id);
      setProjects(remaining);
      if (p?.id === project.id) {
        const next = remaining[0] || null;
        setP(next);
        setDirty(false);
        setProjectInfoDirty(false);
        setSongFieldsDirty(false);
        if (next) {
          localStorage.setItem(activeProjectKey, next.id);
          navigateTab(initialProjectTab(next), next.id);
        } else {
          localStorage.removeItem(activeProjectKey);
          navigateTab('projects', undefined);
        }
      }
      setProjectToDelete(null);
      setMessage(`Projet « ${project.title} » supprimé`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Suppression impossible');
    } finally { setDeletingProjectId(''); }
  }

  async function openCreateModal() {
    if (busy) return;
    if (projectInfoDirty && !(await saveProjectInfo())) return;
    if (dirty && p && !(await save(p.scenes, p))) return;
    setCreateTitle('');
    setCreateTheme('');
    setCreateError('');
    setShowCreateModal(true);
  }

  async function createProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!createTitle.trim() || !createTheme.trim()) {
      setCreateError('Indiquez un titre et un thème pour la vidéo.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`${api}/projects`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: createTitle.trim(), description: createTheme.trim() }),
      });
      const project = await response.json();
      if (!response.ok) throw new Error(project.detail || 'Création impossible');
      updateProjectInList(project);
      setP(project);
      setDirty(false);
      setSongFieldsDirty(false);
      localStorage.setItem(activeProjectKey, project.id);
      navigateTab('lyrics', project.id);
      setShowCreateModal(false);
      setMessage('Projet créé · étape 1 : paroles');
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : 'Création impossible');
    } finally {
      setBusy(false);
    }
  }

  async function upload(file?: File) {
    if (!p || !file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await fetch(`${api}/projects/${p.id}/audio`, { method: 'POST', body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Import impossible');
      setP(result);
      updateProjectInList(result);
      setMessage(result.duration ? `Audio importé · ${fmt(result.duration)}` : 'Audio importé · durée à déterminer (ffprobe indisponible)');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Import impossible');
    } finally {
      setBusy(false);
    }
  }

  async function uploadCharacterReference(characterId: string, file?: File) {
    if (!p || !file || uploadingCharacterReferences) return;
    if (!/\.(png|jpe?g|webp)$/i.test(file.name)) { setMessage('Choisissez une image PNG, JPG ou WebP.'); return; }
    setUploadingCharacterReferences(true);
    try {
      const form = new FormData(); form.append('file', file);
      const response = await fetch(`${api}/projects/${p.id}/characters/${characterId}/reference`, { method: 'POST', body: form });
      const updated: Project = await response.json();
      if (!response.ok) throw new Error((updated as any).detail || `Import impossible pour ${file.name}`);
      setP(current => current?.id === updated.id ? updated : current); updateProjectInList(updated);
      setMessage('Image de référence du personnage ajoutée.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Import impossible');
    } finally {
      setUploadingCharacterReferences(false);
    }
  }

  async function addCharacter() {
    if (!p || !newCharacterName.trim() || addingCharacter) return;
    setAddingCharacter(true);
    try {
      const form = new FormData(); form.append('name', newCharacterName.trim()); form.append('description', newCharacterDescription.trim());
      const response = await fetch(`${api}/projects/${p.id}/characters`, { method: 'POST', body: form });
      const updated: Project = await response.json();
      if (!response.ok) throw new Error((updated as any).detail || 'Impossible d’ajouter le personnage');
      setP(updated); updateProjectInList(updated); setNewCharacterName(''); setNewCharacterDescription('');
      setMessage('Personnage ajouté · cliquez sur son image pour ajouter une référence.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Impossible d’ajouter le personnage'); }
    finally { setAddingCharacter(false); }
  }

  function updateCharacterDraft(characterId: string, field: 'name' | 'description', value: string) {
    if (!p) return;
    const updated = { ...p, characters: p.characters.map((character:any) => character.id === characterId ? { ...character, [field]: value } : character) };
    setP(updated);
  }

  async function saveCharacterField(characterId: string, field: 'name' | 'description', value: string) {
    if (!p) return;
    try {
      const response = await fetch(`${api}/projects/${p.id}/characters/${characterId}`, { method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({[field]:value}) });
      const updated: Project = await response.json();
      if (!response.ok) throw new Error((updated as any).detail || 'Enregistrement du personnage impossible');
      setP(current => current?.id === updated.id ? updated : current); updateProjectInList(updated);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Enregistrement du personnage impossible'); }
  }

  async function deleteCharacter(character: any) {
    if (!p) return;
    setDeletingCharacterId(character.id);
    try {
      const response = await fetch(`${api}/projects/${p.id}/characters/${character.id}`, { method:'DELETE' });
      const updated: Project = await response.json();
      if (!response.ok) throw new Error((updated as any).detail || 'Suppression impossible');
      setP(updated); updateProjectInList(updated); setCharacterToDelete(null); setMessage(`Personnage « ${character.name} » supprimé.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Suppression impossible'); }
    finally { setDeletingCharacterId(''); }
  }

  async function generateCharacterReference(character: any) {
    if (!p || generatingCharacterId) return;
    setGeneratingCharacterId(character.id);
    try {
      const response = await fetch(`${api}/projects/${p.id}/characters/${character.id}/reference/generate`, { method:'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Impossible de lancer Krea2');
      setP(result.project); updateProjectInList(result.project); setMessage(`Référence de « ${character.name} » envoyée à ComfyUI · Krea2`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Génération de référence impossible'); }
    finally { setGeneratingCharacterId(''); }
  }

  async function copyCharacterImageGenCall(character: any) {
    if (!p || startingCodexTask) return;
    setStartingCodexTask(true);
    try {
      const call = `$song-to-music-video\\nDans le projet Frameforge \`${p.id}\`, crée ou remplace uniquement l’image de référence ImageGen du personnage \`${character.id}\` « ${character.name} ». Description : ${character.description}. Respecte le style graphique du projet et son univers. Enregistre l’image dans les références du projet et associe-la au personnage dans project.json. Ne crée aucune image de plan et ne génère aucune vidéo.`;
      await navigator.clipboard.writeText(call);
      setMessage('Appel ImageGen du personnage copié dans le presse-papiers');
      window.setTimeout(() => setMessage(current => current === 'Appel ImageGen du personnage copié dans le presse-papiers' ? '' : current), 3500);
    } catch { setMessage('Impossible de copier dans le presse-papiers. Autorisez son accès pour ce site puis réessayez.'); }
    finally { setStartingCodexTask(false); }
  }

  function update(index: number, key: keyof Scene, value: any) {
    if (!p) return;
    const scenes = [...p.scenes];
    if (key === 'start' && index > 0) {
      const previous = scenes[index - 1];
      const current = scenes[index];
      const boundary = Math.min(current.end - 0.1, Math.max(previous.start + 0.1, Number(value)));
      previous.end = boundary;
      current.start = boundary;
    } else if (key === 'end' && index < scenes.length - 1) {
      const current = scenes[index];
      const next = scenes[index + 1];
      const boundary = Math.min(next.end - 0.1, Math.max(current.start + 0.1, Number(value)));
      current.end = boundary;
      next.start = boundary;
    } else if ((key === 'start' && index === 0) || (key === 'end' && index === scenes.length - 1 && p.duration)) {
      return;
    } else {
      scenes[index] = { ...scenes[index], [key]: value };
    }
    let cursor = 0;
    for (let i = 0; i < scenes.length; i++) {
      const shot = scenes[i];
      const shotDuration = Math.max(0.1, shot.end - shot.start);
      shot.start = Number(cursor.toFixed(3));
      shot.end = Number((shot.start + shotDuration).toFixed(3));
      if (i === scenes.length - 1 && p.duration) shot.end = Math.max(shot.end, p.duration);
      cursor = shot.end;
    }
    setP({ ...p, scenes });
    setDirty(true);
  }

  function alignCut(nextSceneIndex: number, time: number, persist = false) {
    if (!p || nextSceneIndex <= 0 || !Number.isFinite(time)) return;
    const groups = groupPlans(p.scenes);
    if (nextSceneIndex >= groups.length) return;
    const scenes = p.scenes.map(scene => ({ ...scene }));
    const leftLastIndex = groups[nextSceneIndex - 1].lastIndex;
    const rightFirstIndex = groups[nextSceneIndex].firstIndex;
    const left = scenes[leftLastIndex];
    const right = scenes[rightFirstIndex];
    const limit = MAX_PLAN_DURATION_SECONDS;
    const leftPlan = groups[nextSceneIndex - 1];
    const rightPlan = groups[nextSceneIndex];
    const minTime = Math.max(leftPlan.start + 0.1, rightPlan.end - limit);
    const maxTime = Math.min(leftPlan.start + limit, rightPlan.end - 0.1);
    if (minTime > maxTime) {
      setMessage('Ajoutez une coupe supplémentaire pour garder chaque plan sous 15 secondes.');
      return;
    }
    const newTime = Number(Math.min(maxTime, Math.max(minTime, time)).toFixed(3));
    left.end = newTime;
    left.video_url = undefined;
    left.status = 'draft';
    right.start = newTime;
    right.video_url = undefined;
    right.status = 'draft';
    setP({ ...p, scenes });
    setDirty(true);
    if (persist) void save(scenes, { ...p, scenes }, true);
  }

  function splitScene(index: number) {
    if (!p) return;
    const groups = groupPlans(p.scenes);
    const group = groups[index];
    if (!group || group.end - group.start < 0.2) return;
    const scenes = p.scenes.map(scene => ({ ...scene }));
    const source = scenes[group.firstIndex];
    const limit = MAX_PLAN_DURATION_SECONDS;
    const cut = Number((source.end - source.start > limit ? source.start + limit : (source.start + source.end) / 2).toFixed(3));
    const left: Scene = { ...source, end: cut, video_url: undefined, status: 'draft' };
    const right: Scene = {
      ...source,
      id: crypto.randomUUID().slice(0, 10),
      start: cut,
      end: source.end,
      title: `${source.title} (suite)`,
      image_url: undefined,
      video_url: undefined,
      status: 'draft',
      chain_from_previous: false,
    };
    delete left.comfy_prompt_id; delete left.comfy_workflow; delete left.video_chain; delete left.comfy_outputs; delete left.generation_error;
    delete right.comfy_prompt_id; delete right.comfy_workflow; delete right.video_chain; delete right.comfy_outputs; delete right.generation_error;
    scenes.splice(group.firstIndex, 1, left, right);
    setP({ ...p, scenes });
    setDirty(true);
    setCutIndex(index + 1);
    void save(scenes, { ...p, scenes }, true);
  }

  function removeCut(nextSceneIndex: number) {
    if (!p || nextSceneIndex <= 0) return;
    const groups = groupPlans(p.scenes);
    if (nextSceneIndex >= groups.length) return;
    const scenes = p.scenes.map(scene => ({ ...scene }));
    const leftGroup = groups[nextSceneIndex - 1];
    const rightGroup = groups[nextSceneIndex];
    const left = scenes[leftGroup.firstIndex];
    const right = scenes[rightGroup.firstIndex];
    if (['queued', 'running'].includes(left.status) || ['queued', 'running'].includes(right.status)) {
      setMessage('Attendez la fin des deux générations avant de supprimer cette coupe.');
      return;
    }
    if (right.end - left.start > MAX_PLAN_DURATION_SECONDS + 0.001) {
      setMessage('Ces deux plans dépasseraient 15 secondes une fois réunis. Gardez la coupe ou déplacez-la.');
      return;
    }
    const merged: Scene = {
      ...left,
      end: right.end,
      description: [left.description, right.description].filter(Boolean).join('\n'),
      lyrics: [left.lyrics, right.lyrics].filter(Boolean).join('\n'),
      video_prompt: [left.video_prompt, right.video_prompt].filter(Boolean).join('\n\nThen, '),
      video_url: undefined,
      status: 'draft',
    };
    delete merged.comfy_prompt_id; delete merged.comfy_workflow; delete merged.video_chain; delete merged.comfy_outputs; delete merged.generation_error;
    delete (merged as any).render;
    const mergedScenes = scenes.filter(scene => scene.id !== right.id).map(scene => scene.id === left.id ? merged : scene);
    setP({ ...p, scenes: mergedScenes });
    setDirty(true);
    setCutIndex(Math.max(1, nextSceneIndex));
    void save(mergedScenes, { ...p, scenes: mergedScenes }, true);
  }

  function updatePlanTitle(planIndex: number, value: string) {
    if (!p) return;
    const group = groupPlans(p.scenes)[planIndex];
    if (!group) return;
    const scenes = p.scenes.map(scene => scene.id === group.scenes[0].id ? { ...scene, title: value.trim() } : scene);
    setP({ ...p, scenes });
    setDirty(true);
  }

  function updatePlanPrompt(planIndex: number, key: 'image_prompt' | 'video_prompt', value: string) {
    if (!p) return;
    const group = groupPlans(p.scenes)[planIndex];
    if (!group) return;
    const id = group.scenes[0].id;
    const scenes = p.scenes.map(scene => scene.id === id
      ? { ...scene, [key]: value, video_url: undefined, status: 'draft' }
      : scene);
    setP({ ...p, scenes });
    setDirty(true);
  }

  function updatePlanChain(planIndex: number, enabled: boolean) {
    if (!p || planIndex <= 0) return;
    const groups = groupPlans(p.scenes);
    const current = groups[planIndex];
    const previous = groups[planIndex - 1];
    if (!current || !previous) return;
    if (previous.scenes.some(scene => ['queued', 'running'].includes(scene.status))) {
      setMessage('Attendez la fin de la génération du plan précédent avant de modifier son raccord.');
      return;
    }
    const previousId = previous.scenes[0].id;
    const currentId = current.scenes[0].id;
    const scenes = p.scenes.map(scene => {
      if (scene.id === currentId) {
        const updated: Scene = { ...scene, chain_from_previous: enabled, video_url: undefined, status: 'draft' };
        delete updated.comfy_prompt_id; delete updated.comfy_workflow; delete updated.video_chain; delete updated.comfy_outputs; delete updated.generation_error;
        return updated;
      }
      if (scene.id === previousId) {
        const updated = { ...scene, video_url: undefined, status: 'draft' };
        delete updated.comfy_prompt_id; delete updated.comfy_workflow; delete updated.video_chain; delete updated.comfy_outputs; delete updated.generation_error;
        return updated;
      }
      return scene;
    });
    setP({ ...p, scenes });
    setDirty(true);
    void save(scenes, { ...p, scenes }, true);
  }

  async function removePlan(planIndex: number) {
    if (!p) return;
    const group = groupPlans(p.scenes)[planIndex];
    if (!group) return;
    await save(p.scenes.filter(scene => scene.id !== group.scenes[0].id), p);
  }

  function dragCutToPointer(nextSceneIndex: number, event: React.PointerEvent<HTMLButtonElement>, persist = false) {
    const content = document.getElementById('vertical-sync-content');
    if (!content) return;
    const rect = content.getBoundingClientRect();
    alignCut(nextSceneIndex, (event.clientY - rect.top) / pixelsPerSecond, persist);
  }

  async function addScene() {
    if (!p) return;
    const start = p.scenes.length ? Math.max(...p.scenes.map(scene => scene.end)) : 0;
    const scene: Scene = {
      id: crypto.randomUUID().slice(0, 10), start, end: start + 6,
      title: 'Nouveau plan', description: 'Décrivez l’action et le cadrage.',
      lyrics: '', image_prompt: '', video_prompt: '', status: 'draft',
      chain_from_previous: false,
    };
    await save([...p.scenes, scene], p);
  }

  async function removeScene(id: string) {
    if (!p) return;
    await save(p.scenes.filter(scene => scene.id !== id), p);
  }

  async function analyze() {
    if (!p) return;
    setBusy(true);
    try {
      const response = await fetch(`${api}/projects/${p.id}/analyze`, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Analyse impossible');
      setP(result);
      updateProjectInList(result);
      const wordCount = result.transcript.reduce((total: number, segment: { words?: unknown[] }) => total + (segment.words?.length ?? 0), 0);
      setMessage(`ComfyUI · ${result.transcript.length} segments transcrits · ${wordCount} mots horodatés`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Analyse impossible');
    } finally {
      setBusy(false);
    }
  }

  async function generate(scene: Scene) {
    if (!p) return;
    try {
      const response = await fetch(`${api}/projects/${p.id}/scenes/${scene.id}/generate`, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Génération impossible');
      setP(current => {
        if (!current || current.id !== p.id) return current;
        const updated = { ...current, scenes: current.scenes.map(item => item.id === scene.id ? { ...item, status: result.status || 'queued', video_url: undefined, comfy_prompt_id: result.prompt_id, video_chain: result.video_chain } : item) };
        updateProjectInList(updated);
        return updated;
      });
      setMessage(`Plan envoyé à ComfyUI · ${result.prompt_id}`);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Impossible de contacter ComfyUI');
      return false;
    }
  }

  async function generatePlan(plan: PlanGroup) {
    if (!p || generatingPlanKey) return;
    setGeneratingPlanKey(plan.key);
    const pending = plan.scenes.filter(scene => !scene.video_url && (!scene.comfy_prompt_id || scene.status === 'error') && !['queued', 'running'].includes(scene.status));
    if (!pending.length) {
      setMessage('Ce plan est déjà généré ou en cours de génération');
      setGeneratingPlanKey('');
      return;
    }
    let started = 0;
    try {
      for (const scene of pending) {
        if (await generate(scene)) started++;
      }
      if (started) setMessage(`Génération du plan « ${plan.title} » lancée dans ComfyUI`);
    } finally { setGeneratingPlanKey(''); }
  }

  async function generateMissingVideos() {
    if (!p || generatingPlanKey) return;
    setGeneratingPlanKey('*');
    let started = 0;
    const scheduledPlans = new Set<string>();
    try {
      for (let planIndex = 0; planIndex < visiblePlans.length; planIndex++) {
        const plan = visiblePlans[planIndex];
        if (plan.scenes[0].chain_from_previous && planIndex > 0) {
          const previous = visiblePlans[planIndex - 1];
          const previousScene = previous.scenes[0];
          const previousHasVideo = !!previousScene.video_url;
          const previousPending = scheduledPlans.has(previous.key) || ['queued', 'running'].includes(previousScene.status);
          if (!previousHasVideo && (previousPending || !previousScene.video_url)) continue;
        }
        const scene = plan.scenes[0];
        if (scene.video_url || (scene.comfy_prompt_id && scene.status !== 'error') || ['queued', 'running'].includes(scene.status)) continue;
        if (await generate(scene)) { started++; scheduledPlans.add(plan.key); }
      }
      setMessage(started ? `${started} plan(s) envoyé(s) à ComfyUI` : 'Aucune vidéo manquante à générer');
    } finally { setGeneratingPlanKey(''); }
  }

  async function saveGraphicStyle() {
    if (!p) return;
    setSavingStyle(true);
    try {
      const response = await fetch(`${api}/projects/${p.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: { graphic_style: graphicStyle.trim() } }),
      });
      const updated = await response.json();
      if (!response.ok) throw new Error(updated.detail || 'Enregistrement du style impossible');
      setP(updated); updateProjectInList(updated); setGraphicStyle(updated.settings.graphic_style || '');
      setMessage('Style graphique enregistré pour ce projet');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Enregistrement du style impossible');
    } finally { setSavingStyle(false); }
  }

  async function generateReferenceImages() {
    if (!p) return;
    setStartingReferences(true);
    try {
      const saveResponse = await fetch(`${api}/projects/${p.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: { graphic_style: graphicStyle.trim() } }),
      });
      const saved = await saveResponse.json();
      if (!saveResponse.ok) throw new Error(saved.detail || 'Enregistrement du style impossible');
      setP(saved); updateProjectInList(saved);
      const response = await fetch(`${api}/projects/${p.id}/references/generate`, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Impossible de lancer Krea2');
      setP(result.project); updateProjectInList(result.project);
      const failures = result.generation.jobs.filter((job: any) => job.status === 'error').length;
      setMessage(`Krea2 · ${result.generation.jobs.length - failures}/${result.generation.total} plan(s) envoyé(s) à ComfyUI${failures ? ` · ${failures} erreur(s)` : ''}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Génération des références impossible');
    } finally { setStartingReferences(false); }
  }

  async function saveSongFields(silent = false) {
    if (!p) return false;
    setSavingSongFields(true);
    try {
      const response = await fetch(`${api}/projects/${p.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lyrics: lyricsDraft.trim(), music_style: musicStyleDraft.trim(),
          music_bpm: Math.max(60, Math.min(180, Number(musicBpmDraft) || 120)),
          song_duration: Math.max(45, Math.min(240, Number(songDurationDraft) || 120)),
        }),
      });
      const updated = await response.json();
      if (!response.ok) throw new Error(updated.detail || 'Enregistrement des paroles impossible');
      setP(updated); updateProjectInList(updated); setSongFieldsDirty(false);
      setLyricsDraft(String(updated.lyrics || '')); setMusicStyleDraft(String(updated.music_style || ''));
      setMusicBpmDraft(String(updated.music_bpm || 120)); setSongDurationDraft(String(updated.song_duration || 120));
      if (!silent) setMessage('Paroles et réglages musicaux enregistrés');
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Enregistrement des paroles impossible');
      return false;
    } finally { setSavingSongFields(false); }
  }

  async function generateSong() {
    if (!p) return;
    setStartingSong(true);
    try {
      if (songFieldsDirty && !(await saveSongFields())) return;
      const response = await fetch(`${api}/projects/${p.id}/song/generate`, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Impossible de lancer ACE-Step 1.5');
      setP(result.project); updateProjectInList(result.project);
      setMessage('Chanson envoyée à ComfyUI · ACE-Step 1.5');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Génération musicale impossible');
    } finally { setStartingSong(false); }
  }

  async function copySkillCall(action: 'lyrics' | 'plans' | 'images') {
    if (!p) return;
    setStartingCodexTask(true);
    try {
      const request = action === 'lyrics'
        ? 'Écris les paroles originales et les réglages musicaux de ce projet.'
        : action === 'plans'
          ? 'Prépare ou complète les plans et leurs prompts à partir des paroles horodatées et des références du projet.'
          : 'Génère les images de référence de début des plans avec ImageGen et associe-les au storyboard.';
      const skillCall = `$song-to-music-video\nDans le projet Frameforge \`${p.id}\`, ${request}`;
      await navigator.clipboard.writeText(skillCall);
      const copiedMessage = 'Appel au skill song-to-music-video copié dans le presse-papiers';
      setMessage(copiedMessage);
      window.setTimeout(() => setMessage(current => current === copiedMessage ? '' : current), 3500);
    } catch (error) {
      setMessage('Impossible de copier dans le presse-papiers. Autorisez son accès pour ce site puis réessayez.');
    } finally { setStartingCodexTask(false); }
  }

  async function copyPlanSkillCall() {
    await copySkillCall('plans');
  }

  async function copyLyricsSkillCall() {
    await copySkillCall('lyrics');
  }

  async function copyImageGenSkillCall() {
    await copySkillCall('images');
  }

  async function exportVideo() {
    if (!p) return;
    setExportingVideo(true);
    setMessage('Démarrage de l’export MP4…');
    try {
      const response = await fetch(`${api}/projects/${p.id}/export`, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Export impossible');
      const updated = { ...p, settings: { ...p.settings, video_export: result } };
      setP(updated); updateProjectInList(updated);
      setMessage('Export MP4 en cours… cette opération peut prendre quelques minutes.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Export impossible');
    } finally { setExportingVideo(false); }
  }

  async function checkSetup() {
    setCheckingSetup(true);
    try {
      const response = await fetch(`${api}/setup/diagnostics`, { method:'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Vérification impossible');
      setDiagnostics(result); setAppConfig(result.config || appConfig);
      if (result.config?.image_provider) setImageProvider(result.config.image_provider);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Vérification impossible'); }
    finally { setCheckingSetup(false); }
  }

  async function saveAppConfig() {
    setSavingAppConfig(true);
    try {
      const response = await fetch(`${api}/config`, { method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify(appConfig) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Enregistrement impossible');
      setAppConfig(result); setImageProvider(result.image_provider); setMessage('Configuration enregistrée');
      await checkSetup();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Enregistrement impossible'); }
    finally { setSavingAppConfig(false); }
  }

  async function saveDefaultImageProvider(provider:'krea2'|'imagegen') {
    setImageProvider(provider); setAppConfig((current:any) => ({...current,image_provider:provider}));
    try {
      const response = await fetch(`${api}/config`, { method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...appConfig,image_provider:provider}) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Enregistrement impossible');
      setAppConfig(result);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Enregistrement du moteur par défaut impossible'); }
  }

  async function repairSetup() {
    setRepairingSetup(true); setSetupState({status:'running',steps:[],progress:0});
    try {
      const response = await fetch(`${api}/setup/repair`, {method:'POST'}), result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Réparation impossible');
      const poll = window.setInterval(async () => {
        try {
          const status = await fetch(`${api}/setup/repair/status`).then(r => r.json());
          setSetupState(status);
          if (['complete','partial','error'].includes(status.status)) {
            window.clearInterval(poll); setRepairingSetup(false);
            if (status.diagnostics) { setDiagnostics(status.diagnostics); setAppConfig(status.diagnostics.config || appConfig); }
            if (status.error) setMessage(status.error);
            else setMessage(status.status === 'complete' ? 'Configuration réparée' : 'Réparation terminée · consultez les vérifications');
          }
        } catch { window.clearInterval(poll); setRepairingSetup(false); }
      }, 2000);
    } catch (error) { setRepairingSetup(false); setSetupState({status:'error',error:error instanceof Error ? error.message : String(error)}); }
  }

  useEffect(() => { if (tab === 'settings') void checkSetup(); }, [tab]);

  const showProjects = tab === 'projects' || (!p && tab !== 'settings');
  const timelineDuration = Math.max(p?.duration || 0, ...(p?.scenes || []).map(scene => scene.end), 1);
  const verticalTimelineHeight = timelineDuration * pixelsPerSecond;
  const visiblePlans = groupPlans(p?.scenes || []);
  const maxPlanDuration = MAX_PLAN_DURATION_SECONDS;
  const activeCutIndex = visiblePlans.length > 1 ? (cutIndex === 0 ? 0 : Math.min(Math.max(1, cutIndex), visiblePlans.length - 1)) : 0;
  const selectedPlan = visiblePlans.find(group => group.scenes.some(scene => scene.id === selectedSceneId)) || visiblePlans[0] || null;
  const selectedPlanIndex = selectedPlan ? visiblePlans.findIndex(group => group.key === selectedPlan.key) : -1;
  const missingCharacterReferences = !p?.characters?.length ? ['au moins un personnage'] : p.characters
    .filter((character: any) => !(character.reference_url || character.reference_image))
    .map((character: any) => character.name || 'Personnage');
  const characterReferencesReady = !!p?.characters?.length && missingCharacterReferences.length === 0;

  return <div className="app">
    <aside className="rail">
      <div className="brand"><div className="brand-icon"><img src="/frameforge-logo.png" alt=""/></div><span>FRAMEFORGE</span></div>
      <div className="rail-label">ESPACE</div>
      <button className={`rail-item ${tab !== 'projects' ? 'active' : ''}`} onClick={() => navigateTab('transcript')}><Clapperboard/> Studio</button>
      <button className={`rail-item ${tab === 'projects' ? 'active' : ''}`} onClick={() => navigateTab('projects', undefined)}><FolderOpen/> Projets</button>
      <div className="rail-bottom"><button className={`rail-item ${tab === 'settings' ? 'active' : ''}`} aria-label="Configuration" title="Configuration" onClick={() => navigateTab('settings')}><Settings/> Configuration</button></div>
    </aside>

    <main>
      <header>
        <div>
          <div className="eyebrow">STUDIO DE PRODUCTION</div>
          <h1>{tab === 'settings' ? 'Configuration' : showProjects ? 'Vos projets' : p?.title}</h1>
          {tab !== 'settings' && !showProjects && p?.description && <p className="project-theme" title={p.description}>{p.description}</p>}
        </div>
        <div className="header-actions">
          <span className={`connection ${comfy?.connected ? 'online' : ''}`}><i/>{comfy?.connected ? 'ComfyUI connecté' : 'ComfyUI hors ligne'}</span>
          {tab !== 'settings' && <StyledSelect className="project-select" aria-label="Projet actif" value={p?.id || ''} onChange={event => void selectProject(event.target.value)} disabled={busy || projects.length === 0}>
            {!p && <option value="">Sélectionner un projet</option>}
            {projects.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}
          </StyledSelect>}
          {tab !== 'settings' && <button className="icon-btn" aria-label="Actualiser les projets" onClick={() => void refresh()} disabled={busy}><RefreshCw size={17}/></button>}
        </div>
      </header>

      {tab === 'settings' ? <section className="setup-page">
        <div className="settings-heading"><div className="settings-icon"><Settings size={19}/></div><div><h2>Vérifier et réparer l’installation</h2><p>Frameforge cherche ComfyUI, ses modèles et FFmpeg sur cet ordinateur.</p></div></div>
        <div className="settings-card setup-config-card">
          <div className="setup-grid">
            <label className="create-field">Adresse ComfyUI<input value={appConfig.comfyui_url || ''} onChange={event => setAppConfig({...appConfig,comfyui_url:event.target.value})} placeholder="http://127.0.0.1:8188"/></label>
            <label className="create-field">Chemin Comfy CLI <small>Laissez vide pour la découverte automatique.</small><input value={appConfig.comfy_cli_path || ''} onChange={event => setAppConfig({...appConfig,comfy_cli_path:event.target.value})} placeholder="Découvert automatiquement"/></label>
            <label className="create-field">Chemin FFmpeg <small>Laissez vide pour utiliser PATH ou la découverte automatique.</small><input value={appConfig.ffmpeg_path || ''} onChange={event => setAppConfig({...appConfig,ffmpeg_path:event.target.value})} placeholder="Découvert automatiquement"/></label>
            <label className="create-field">Moteur d’image par défaut<StyledSelect value={appConfig.image_provider || imageProvider} onChange={event => setAppConfig({...appConfig,image_provider:event.target.value})}><option value="krea2">Krea2 · ComfyUI local</option><option value="imagegen">ImageGen · Codex</option></StyledSelect><small>Valeur proposée par défaut pour les images de référence et les premières frames.</small></label>
            <label className="create-field">Whisper dans ComfyUI<StyledSelect value={appConfig.whisper_model || 'small'} onChange={event => setAppConfig({...appConfig,whisper_model:event.target.value})}><option value="tiny">tiny · plus rapide</option><option value="base">base</option><option value="small">small · recommandé</option><option value="medium">medium · plus précis</option><option value="large-v3">large-v3 · très précis</option></StyledSelect></label>
            <label className="create-field">Appareil Whisper<StyledSelect value={appConfig.whisper_device || 'cuda'} onChange={event => setAppConfig({...appConfig,whisper_device:event.target.value})}><option value="cuda">NVIDIA CUDA</option><option value="cpu">CPU</option></StyledSelect></label>
          </div>
          <div className="settings-actions"><button className="outline" onClick={() => void checkSetup()} disabled={checkingSetup || repairingSetup}><RefreshCw size={15}/>{checkingSetup ? 'Vérification…' : 'Vérifier maintenant'}</button><button className="primary" onClick={() => void saveAppConfig()} disabled={savingAppConfig || repairingSetup}>{savingAppConfig ? 'Enregistrement…' : 'Enregistrer la configuration'}</button></div>
        </div>
        <div className="settings-card setup-diagnostics-card">
          <div className="settings-card-title"><b>Diagnostic de cette machine</b><span>{checkingSetup ? 'Analyse en cours…' : diagnostics ? diagnostics.ready ? 'Tout est prêt' : 'Des éléments sont à corriger' : 'En attente de vérification'}</span></div>
          {diagnostics?.checks?.length ? <div className="setup-check-list">{diagnostics.checks.map((check:any)=><div className={`setup-check ${check.ok?'ok':'missing'}`} key={check.id}><span>{check.ok?<CheckCircle2 size={16}/>:<AlertTriangle size={16}/>}</span><div><b>{check.label}</b><small>{check.detail}</small></div></div>)}</div> : <p className="settings-note">Lancez une vérification pour voir quels outils, modèles et nœuds ComfyUI sont disponibles.</p>}
          {diagnostics?.missing_models?.length > 0 && <p className="setup-download-note">Les téléchargements manquants représentent environ {(diagnostics.total_download_bytes / 1_000_000_000).toFixed(1)} Go. Ils seront enregistrés dans le ComfyUI découvert.</p>}
          {setupState?.status === 'running' && <div className="setup-progress" role="status" aria-live="polite"><b>Réparation en cours…</b><div>{(setupState.steps || []).map((step:string)=><small key={step}>{step}</small>)}</div></div>}
          {setupState?.error && <p className="setup-error" role="alert">{setupState.error}</p>}
          <div className="settings-actions"><button className="primary" onClick={() => void repairSetup()} disabled={repairingSetup || checkingSetup || !diagnostics || diagnostics.ready}>{repairingSetup ? 'Réparation en cours…' : 'Réparer les problèmes détectés'}</button></div>
          <p className="settings-note">La réparation installe FFmpeg avec WinGet et télécharge uniquement les modèles absents. ComfyUI fournit son propre environnement Python; Frameforge lui-même n’en a pas besoin.</p>
        </div>
      </section> : showProjects || !p ? <section className="projects-page">
        <div className="projects-heading">
          <div><h2>Projets vidéo</h2><p>Chaque projet garde sa piste audio, ses personnages, sa transcription et son storyboard.</p></div>
          <button className="primary" onClick={() => void openCreateModal()} disabled={busy}><Plus size={16}/> Créer un projet</button>
        </div>
        {loadingProjects ? <div className="empty-card">Chargement des projets…</div> : projects.length === 0 ?
          <div className="empty-card"><div className="empty-icon"><FolderOpen/></div><h3>Aucun projet pour l’instant</h3><p>Créez un projet pour commencer un nouveau clip musical.</p><button className="primary" onClick={() => void openCreateModal()} disabled={busy}><Plus size={16}/> Créer le premier projet</button></div> :
          <div className="project-grid">{projects.map(project => {
            const cover = projectCover(project);
            return <article className={`project-card ${p?.id === project.id ? 'current' : ''}`} key={project.id}>
              <div className="project-card-cover">
                {cover && <img className="project-card-watermark" src={cover} alt="" loading="lazy"/>}
                <div className="project-card-cover-shade"/>
                <div className="project-card-top"><div className="project-card-icon"><Film size={19}/></div>{p?.id === project.id && <span className="current-badge">OUVERT</span>}</div>
                <div className="project-card-cover-copy"><h3>{project.title}</h3>{project.description && <p title={project.description}>{project.description}</p>}</div>
              </div>
              <div className="project-card-content"><p className="project-id">ID · {project.id}</p>
                <div className="project-meta"><span><Clapperboard size={14}/>{groupPlans(project.scenes || []).length} plans</span><span><Music2 size={14}/>{project.audio_url ? 'Chanson prête' : project.lyrics ? 'Paroles prêtes' : 'À écrire'}</span></div>
                <div className="project-card-bottom"><small>{project.updated_at ? `Modifié le ${new Date(project.updated_at).toLocaleDateString()}` : 'Projet local'}</small><div className="project-card-actions"><button className="outline" onClick={() => void selectProject(project.id)} disabled={busy || p?.id === project.id}>{p?.id === project.id ? 'Projet ouvert' : 'Ouvrir'}</button><button className="icon-btn danger project-delete" aria-label={`Supprimer le projet ${project.title}`} title="Supprimer le projet" onClick={() => setProjectToDelete(project)} disabled={!!deletingProjectId}><Trash2 size={15}/></button></div></div>
              </div>
            </article>;
          })}</div>}
      </section> : <>
        <nav className="tabs">{projectTabs.map(({ key, label, Icon }) => <button key={key} className={tab === key ? 'selected' : ''} onClick={() => navigateTab(key)}><Icon size={14}/><span>{label}</span></button>)}</nav>

        {tab === 'project' && <section className="project-settings project-details-page">
          <div className="settings-card project-details-card">
            <label className="create-field" htmlFor="project-title">Titre du projet<input id="project-title" required maxLength={120} value={projectTitleDraft} onChange={event => { setProjectTitleDraft(event.target.value); setProjectInfoDirty(true); }} onBlur={() => { if (projectInfoDirty) void saveProjectInfo('title'); }}/><small>{projectTitleDraft.length}/120</small></label>
            <label className="create-field" htmlFor="project-description">Description du projet<textarea id="project-description" rows={7} maxLength={1000} value={projectDescriptionDraft} onChange={event => { setProjectDescriptionDraft(event.target.value); setProjectInfoDirty(true); }} onBlur={() => { if (projectInfoDirty) void saveProjectInfo('description'); }} placeholder="Décrivez le thème, l’histoire, l’ambiance et l’univers visuel du clip…"/><small>{projectDescriptionDraft.length}/1000 · Cette description sert de contexte pour les paroles, les plans et les prompts.</small></label>
          </div>
        </section>}

        {tab === 'lyrics' && <section className="song-stage">
          <div className="story-head"><div><p>Écrivez ou faites générer les paroles et les réglages musicaux pour « {p.title} ».</p></div><div className="story-actions"><button className="primary" onClick={() => void copyLyricsSkillCall()} disabled={startingCodexTask || savingSongFields}>{startingCodexTask ? 'Copie du skill…' : <><Bot size={15}/> Copier l’appel au skill paroles</>}</button></div></div>
          <div className="settings-card lyrics-editor-card"><label className="create-field" htmlFor="project-lyrics">Paroles<textarea id="project-lyrics" rows={18} maxLength={12000} value={lyricsDraft} onChange={event => { setLyricsDraft(event.target.value); setSongFieldsDirty(true); }} onBlur={() => { if (songFieldsDirty) void saveSongFields(true); }} placeholder="Les paroles générées par ChatGPT apparaîtront ici. Vous pourrez ensuite les modifier avant de créer la chanson."/><small>{lyricsDraft.length}/12000 caractères · Les balises [Verse], [Chorus] et [Bridge] aident ACE-Step à suivre la structure.</small></label></div>
          <div className="settings-card lyrics-music-card"><div className="settings-card-title"><b>Direction musicale pour ACE-Step 1.5</b><span>Générée avec les paroles, puis modifiable</span></div><label className="create-field" htmlFor="music-style">Style musical<textarea id="music-style" rows={3} maxLength={1200} value={musicStyleDraft} onChange={event => { setMusicStyleDraft(event.target.value); setSongFieldsDirty(true); }} onBlur={() => { if (songFieldsDirty) void saveSongFields(true); }} placeholder="Genre, ambiance, instrumentation et type de voix…"/><small>{musicStyleDraft.length}/1200 · Évitez les noms d’artistes; décrivez les caractéristiques musicales.</small></label><div className="music-parameters"><label className="create-field">Tempo (BPM)<input type="number" min="60" max="180" value={musicBpmDraft} onChange={event => { setMusicBpmDraft(event.target.value); setSongFieldsDirty(true); }} onBlur={() => { if (songFieldsDirty) void saveSongFields(true); }}/></label><label className="create-field">Durée cible (secondes)<input type="number" min="45" max="240" step="5" value={songDurationDraft} onChange={event => { setSongDurationDraft(event.target.value); setSongFieldsDirty(true); }} onBlur={() => { if (songFieldsDirty) void saveSongFields(true); }}/></label></div><div className="stage-footer"><p className="settings-note">Les modifications sont enregistrées automatiquement lorsque vous quittez un champ. Le bouton ci-dessus copie l’appel au skill du dépôt dans le presse-papiers.</p></div></div>
        </section>}

        {tab === 'song' && <section className="song-stage">
          <div className="story-head"><div><p>Générez le morceau à partir des paroles avec ACE-Step 1.5 dans ComfyUI.</p></div></div>
          <div className="settings-card song-generate-card"><div className="song-generation-model"><div className="audio-icon"><Music2/></div><div><b>ACE-Step 1.5 · Text to Music</b><span>Modèle local ComfyUI · {songDurationDraft || 120} s · {musicBpmDraft || 120} BPM</span></div><span className={`settings-connection ${comfy?.connected ? 'online' : ''}`}><i/>{comfy?.connected ? 'ComfyUI connecté' : 'ComfyUI hors ligne'}</span></div><p>{lyricsDraft.trim() ? `${lyricsDraft.trim().split(/\s+/).length} mots de paroles prêts` : 'Aucune parole enregistrée'} · {musicStyleDraft.trim() || 'Aucun style musical défini'}</p><button className="primary" onClick={() => void generateSong()} disabled={startingSong || savingSongFields || !lyricsDraft.trim() || !musicStyleDraft.trim() || ['queued','running'].includes(p.settings?.song_generation?.status)}><Music2 size={16}/>{startingSong ? 'Envoi à ComfyUI…' : ['queued','running'].includes(p.settings?.song_generation?.status) ? 'Génération en cours…' : 'Générer la chanson avec Audio ACE-Step 1.5'}</button><label className="upload song-import"><Upload size={15}/> Importer une chanson existante<input type="file" accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg" onChange={event => void upload(event.target.files?.[0])}/></label></div>
          {p.settings?.song_generation && <div className="settings-card song-job-status"><div className="generation-status-top"><b>Génération ComfyUI</b><span>{p.settings.song_generation.status === 'complete' ? 'Terminée' : p.settings.song_generation.status === 'error' ? 'Erreur' : p.settings.song_generation.status === 'queued' || p.settings.song_generation.status === 'running' ? 'En cours' : p.settings.song_generation.status}</span></div>{p.settings.song_generation.error && <p className="song-job-error">{p.settings.song_generation.error}</p>}</div>}
          {p.audio_url && <div className="settings-card generated-audio-card"><div className="settings-card-title"><b>Chanson du projet</b><span>{p.duration ? fmt(p.duration) : 'Durée inconnue'} · {p.audio_url.split('/').pop()}</span></div><audio controls preload="metadata" src={p.audio_url}/><div className="stage-footer"><p className="settings-note">Utilisez l’onglet Plans pour créer et aligner les séquences.</p></div></div>}
        </section>}

        {tab === 'transcript' && <section className="transcript-editor">
            <div className="story-head"><div><h2>Paroles et coupes</h2><p>Glissez une poignée pour déplacer la coupe entre ses deux plans voisins. Les autres coupes restent fixes. « + Couper » scinde un plan; × fusionne deux plans adjacents.{dirty && <span className="unsaved"> · Modifications à enregistrer</span>}</p></div><div className="story-actions"><button className="outline transcript-analyze" disabled={!p.audio_url || busy} onClick={() => void analyze()}><AudioLines size={15}/>{busy ? 'Analyse ComfyUI en cours…' : 'Analyser & transcrire via ComfyUI'}</button><button className="outline codex-action" onClick={() => void copyPlanSkillCall()} disabled={startingCodexTask || savingStyle || !p.audio_url}>{startingCodexTask ? 'Copie du skill…' : <><Bot size={15}/> Copier l’appel au skill plans</>}</button><button className="primary" onClick={() => imageProvider === 'krea2' ? void generateReferenceImages() : void copyImageGenSkillCall()} disabled={startingReferences || savingStyle || startingCodexTask || !characterReferencesReady || !graphicStyle.trim() || !p.scenes.length || ['queued','running'].includes(p.settings?.reference_generation?.status)}>{imageProvider === 'krea2' ? <WandSparkles size={15}/> : <Bot size={15}/>} {startingReferences ? 'Préparation…' : startingCodexTask ? 'Copie du skill…' : imageProvider === 'krea2' ? 'Générer les images de début' : 'Copier l’appel au skill ImageGen'}</button></div></div>
          <details className="plans-config">
            <summary><span>Configuration du projet</span><small>Style graphique · Plans et images · Rendu</small></summary>
            <div className="plans-config-content">
              <div className="settings-card"><label className="create-field" htmlFor="graphic-style">Style graphique<textarea id="graphic-style" rows={5} maxLength={2000} value={graphicStyle} onChange={event => setGraphicStyle(event.target.value)} placeholder="Ex. illustration 3D de conte, couleurs turquoise et corail, lumière douce, formes stylisées…"/><small>Décrit l’apparence commune des images du storyboard. Le prompt de chaque plan continue à décrire son contenu. {graphicStyle.length}/2000</small></label>
                <div className="settings-actions"><button className="outline" onClick={() => void saveGraphicStyle()} disabled={savingStyle || startingReferences || startingCodexTask}>{savingStyle ? 'Enregistrement…' : 'Enregistrer le style'}</button></div>
                <div className="reference-generator-controls"><label className="provider-picker">MOTEUR D’IMAGE<StyledSelect value={imageProvider} onChange={event => void saveDefaultImageProvider(event.target.value as 'krea2' | 'imagegen')} disabled={startingReferences || startingCodexTask}><option value="krea2">Krea2 · ComfyUI local</option><option value="imagegen">ImageGen · Codex</option></StyledSelect></label></div>
                <p className="settings-note">Choisissez Krea2 pour générer directement dans ComfyUI, ou ImageGen pour copier dans le presse-papiers l’appel au skill du dépôt. Collez cet appel dans Codex pour générer les images et les associer au storyboard.</p>
                <p className="settings-note">Utilise le modèle Krea2 local installé dans ComfyUI. Une image de départ 16:9 est générée pour chaque plan; les tâches peuvent prendre plusieurs minutes selon la taille du storyboard.</p>
                {!characterReferencesReady && <p className="settings-note reference-required" role="status">Avant de créer les images de début, ajoutez une image de référence à chaque personnage dans l’encart Personnages{missingCharacterReferences.length ? ` · à compléter : ${missingCharacterReferences.join(', ')}` : ''}.</p>}
              </div>
              {p.settings?.reference_generation && <div className="settings-card generation-status"><div className="generation-status-top"><b>Génération des images de référence</b><span>{p.settings.reference_generation.completed}/{p.settings.reference_generation.total} terminées</span></div><div className="generation-progress"><i style={{width:`${p.settings.reference_generation.total ? p.settings.reference_generation.completed / p.settings.reference_generation.total * 100 : 0}%`}}/></div><div className="generation-jobs">{p.settings.reference_generation.jobs?.map((job:any) => <div key={job.scene_id} className="generation-job"><span>{job.title}</span><small className={job.status}>{job.status === 'complete' ? 'Image prête' : job.status === 'error' ? job.error : 'En attente dans ComfyUI'}</small></div>)}</div></div>}
            </div>
          </details>
          <details className="plans-config plans-characters">
            <summary><span>Personnages</span><small>{p.characters.length ? `${p.characters.length} personnage${p.characters.length > 1 ? 's' : ''} · ${p.characters.filter((character:any) => character.reference_url || character.reference_image).length} références` : 'Aucun personnage'}</small></summary>
            <div className="plans-characters-content">
              <form className="character-add-form" onSubmit={event => { event.preventDefault(); void addCharacter(); }}>
                <div className="character-add-heading"><span><Plus size={16}/></span><div><b>Ajouter un personnage</b><small>Décrivez son apparence avant de créer ou choisir sa référence.</small></div></div>
                <div className="character-add-fields"><label className="create-field">Nom du personnage<input value={newCharacterName} onChange={event => setNewCharacterName(event.target.value)} placeholder="Ex. Le devin américain" required maxLength={100}/></label>
                <label className="create-field">Description physique<textarea value={newCharacterDescription} onChange={event => setNewCharacterDescription(event.target.value)} placeholder="Apparence, vêtements, traits à conserver…" rows={2} maxLength={1200}/></label>
                <button className="primary" type="submit" disabled={addingCharacter || !newCharacterName.trim()}>{addingCharacter ? 'Ajout…' : 'Ajouter le personnage'}</button></div>
              </form>
              <p className="character-reference-hint">Ajoutez le personnage avant son image. Cliquez ensuite sur l’aperçu ou le placeholder pour choisir un fichier, ou créez une référence avec {imageProvider === 'krea2' ? 'Krea2 dans ComfyUI' : 'ImageGen dans Codex'}.</p>
              {p.characters.length ? p.characters.map((character:any) => <article className="plan-character-card" key={character.id || character.name}>
                <label className={`plan-character-image character-reference-picker ${uploadingCharacterReferences ? 'uploading' : ''}`} title="Cliquer pour choisir l’image de référence du personnage">
                  {character.reference_url || character.reference_image ? <img src={character.reference_url || character.reference_image} alt={`Référence de ${character.name || 'personnage'}`}/> : <><UserRound size={20}/><small>Ajouter l’image</small></>}
                  <input type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" disabled={uploadingCharacterReferences} onChange={event => { void uploadCharacterReference(character.id, event.currentTarget.files?.[0]); event.currentTarget.value = ''; }}/>
                </label>
                <div className="plan-character-fields">
                  <input aria-label={`Nom du personnage ${character.name || ''}`} value={character.name || ''} placeholder="Nom du personnage" maxLength={100} onChange={event => updateCharacterDraft(character.id, 'name', event.target.value)} onBlur={event => void saveCharacterField(character.id, 'name', event.currentTarget.value)}/>
                  <textarea aria-label={`Description de ${character.name || 'personnage'}`} value={character.description || ''} placeholder="Description du personnage…" maxLength={1200} rows={3} onChange={event => updateCharacterDraft(character.id, 'description', event.target.value)} onBlur={event => void saveCharacterField(character.id, 'description', event.currentTarget.value)}/>
                  <div className="plan-character-actions">
                    {imageProvider === 'krea2' ? <button className="outline" onClick={() => void generateCharacterReference(character)} disabled={generatingCharacterId === character.id || !!generatingCharacterId || activeCharacterJobs.length > 0 || savingStyle || !character.name?.trim() || !character.description?.trim()}><WandSparkles size={13}/>{generatingCharacterId === character.id ? 'Envoi…' : character.reference_generation?.status === 'queued' || character.reference_generation?.status === 'running' ? 'Génération…' : 'Créer référence Krea2'}</button> : <button className="outline codex-action" onClick={() => void copyCharacterImageGenCall(character)} disabled={startingCodexTask || !character.name?.trim() || !character.description?.trim()}><Bot size={13}/>Copier appel ImageGen</button>}
                    <button className="outline character-delete-button" onClick={() => setCharacterToDelete(character)} aria-label={`Supprimer ${character.name}`} title="Supprimer le personnage"><Trash2 size={13}/></button>
                  </div>
                  {character.reference_generation?.status === 'error' && <small className="character-reference-error">{character.reference_generation.error || 'Échec de la génération de référence'}</small>}
                </div>
              </article>) : <p className="plan-characters-empty">Ajoutez d’abord un personnage, puis cliquez sur son image pour choisir une référence ou générez-la avec le moteur sélectionné.</p>}
            </div>
          </details>
          <div className="transcript-workspace">
          <div className="vertical-sync" aria-label="Frise verticale des séquences et paroles">
            <div className="vertical-sync-head"><b>PLANS · CLIQUEZ POUR SÉLECTIONNER OU + POUR CRÉER UN PLAN</b><b>PAROLES HORODATÉES · CLIQUEZ UN MOT POUR ALIGNER</b><b>IMAGE DE DÉBUT</b></div>
            <div className="vertical-sync-content" id="vertical-sync-content" style={{ height: `${verticalTimelineHeight}px` }}>
              <div className="vertical-sequence-track">
                {Array.from({ length: Math.floor(timelineDuration / 30) + 1 }, (_, index) => <div className="vertical-time-tick" key={index} style={{ top: `${Math.min(index * 30, timelineDuration) * pixelsPerSecond}px` }}><span>{fmt(Math.min(index * 30, timelineDuration))}</span></div>)}
                {visiblePlans.map((plan, index) => { const scene = plan.scenes[0]; return <div key={plan.key} role="group" aria-label={`Sélectionner le plan ${plan.title}`} aria-current={selectedPlan?.key === plan.key ? 'true' : undefined} tabIndex={0} onClick={() => { setSelectedSceneId(scene.id); setCutIndex(index); }} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedSceneId(scene.id); setCutIndex(index); } }} className={`vertical-scene ${selectedPlan?.key === plan.key ? 'scene-selected' : ''} ${activeCutIndex === index ? 'cut-selected' : ''}`} style={{ top: `${plan.start * pixelsPerSecond}px`, height: `${Math.max(2, (plan.end - plan.start) * pixelsPerSecond)}px` }}>
                  <small>{String(index + 1).padStart(2, '0')} · {fmt(plan.start)}–{fmt(plan.end)}</small><strong>{plan.title}</strong><button className="split-scene" title={`Créer un nouveau plan après « ${plan.title} »`} onClick={event => { event.stopPropagation(); splitScene(index); }}>+ Couper</button>
                </div>; })}
                {visiblePlans.slice(1).map((plan, i) => { const nextIndex = i + 1; const isActive = activeCutIndex === nextIndex; const left = visiblePlans[i]; return <React.Fragment key={`cut-${plan.key}`}>
                  <button className={`vertical-cut-grip ${isActive ? 'selected' : ''} ${draggingCut === nextIndex ? 'dragging' : ''}`} style={{ top: `${plan.start * pixelsPerSecond}px` }} title={`Glisser pour déplacer la coupe ${i + 1}`} aria-label={`Glisser la coupe entre ${left.title} et ${plan.title}`} onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); setSelectedSceneId(plan.scenes[0].id); setCutIndex(nextIndex); setDraggingCut(nextIndex); dragCutToPointer(nextIndex, event); }} onPointerMove={event => { if (draggingCut === nextIndex) dragCutToPointer(nextIndex, event); }} onPointerUp={event => { setDraggingCut(null); dragCutToPointer(nextIndex, event, true); }} onPointerCancel={() => { setDraggingCut(null); if (dirty) void save(p.scenes, p, true); }} onClick={() => { setSelectedSceneId(plan.scenes[0].id); setCutIndex(nextIndex); }}><i/></button>
                  <button className="vertical-cut-delete" style={{ top: `${plan.start * pixelsPerSecond}px` }} title={`Supprimer la coupe entre ${left.title} et ${plan.title}`} aria-label={`Supprimer la coupe ${i + 1}`} onClick={() => removeCut(nextIndex)}>×</button>
                </React.Fragment>; })}
              </div>
              <div className="vertical-lyrics-track">{p.transcript.length ? p.transcript.map((entry, index) => <article className="vertical-lyric" key={entry.id || index} style={{ top: `${entry.start * pixelsPerSecond}px`, minHeight: `${Math.max(28, (entry.end - entry.start) * pixelsPerSecond)}px` }}>
                <code>{fmt(entry.start)}–{fmt(entry.end ?? entry.start)}</code><span className="lyric-text">{entry.text}</span><div className="lyric-words">{entry.words?.length ? entry.words.map((word: any, wordIndex: number) => <button key={wordIndex} className={`lyric-word ${Math.abs((visiblePlans[activeCutIndex]?.start || 0) - word.start) < 0.05 ? 'at-cut' : ''}`} title={`Aligner la coupe sur « ${word.text.trim()} » à ${fmt(word.start)}`} disabled={!activeCutIndex} onClick={() => alignCut(activeCutIndex, word.start, true)}>{word.text.trim()}</button>) : <button className="small-btn" disabled={!activeCutIndex} onClick={() => alignCut(activeCutIndex, entry.start, true)}>Aligner la coupe ici</button>}</div>
              </article>) : <div className="empty-card panel-empty"><AudioLines/><h3>Aucune transcription</h3><p>Importez un audio et lancez l’analyse. Whisper doit être installé localement.</p></div>}</div>
              <div className="vertical-reference-track" aria-label="Images de début des plans">
                {visiblePlans.map((plan, index) => { const scene = plan.scenes[0]; return <button type="button" key={plan.key} className={`vertical-reference ${selectedPlan?.key === plan.key ? 'scene-selected' : ''}`} aria-label={`Sélectionner ${plan.title}`} onClick={() => { setSelectedSceneId(scene.id); setCutIndex(index); }} style={{ top: `${plan.start * pixelsPerSecond}px`, height: `${Math.max(2, (plan.end - plan.start) * pixelsPerSecond)}px` }}>
                  {scene.image_url ? <img src={scene.image_url} alt={`Image de début : ${plan.title}`} /> : scene.video_url ? <video src={scene.video_url} muted playsInline preload="metadata" aria-label={`Aperçu de ${plan.title}`} /> : <span><Film size={18}/>Aucune image</span>}
                </button>; })}
              </div>
            </div>
          </div>
          <aside className="transcript-prompt-panel" aria-live="polite">
            {selectedPlan ? <>
              <div className="transcript-prompt-heading"><span>ÉDITION DU PLAN</span><small>{fmt(selectedPlan.start)}–{fmt(selectedPlan.end)}</small></div>
              <label className="transcript-plan-title">NOM DU PLAN
                <input value={selectedPlan.title} onChange={event => updatePlanTitle(selectedPlanIndex, event.target.value)} onBlur={() => { if (dirty) void save(p.scenes, p, true); }} aria-label="Nom du plan sélectionné"/>
              </label>
              <label className={`plan-chain-option ${selectedPlanIndex <= 0 ? 'unavailable' : ''}`}>
                <input type="checkbox" checked={!!selectedPlan.scenes[0].chain_from_previous} disabled={selectedPlanIndex <= 0 || busy || selectedPlan.scenes.some(scene => ['queued','running'].includes(scene.status)) || visiblePlans[selectedPlanIndex - 1]?.scenes.some(scene => ['queued','running'].includes(scene.status))} onChange={event => updatePlanChain(selectedPlanIndex, event.target.checked)}/>
                <span><b>Enchaîner avec le plan précédent</b><small>Le plan précédent termine sur l’image de départ de celui-ci. Si elle est absente, sa dernière image vidéo sert de départ.</small></span>
              </label>
              {selectedPlan.scenes[0].chain_from_previous && !selectedPlan.scenes[0].image_url && <p className="plan-chain-warning">Ce plan n’a pas d’image de référence : génère d’abord le précédent. Sa dernière image servira automatiquement de départ à ce plan.</p>}
              <label className="transcript-prompt-label">PROMPT IMAGE DE DÉPART
                <small>Décrit le contenu de l’image, sans le style graphique.</small>
                <textarea value={selectedPlan.scenes[0].image_prompt || ''} placeholder="Lieu, cadrage, personnages et action visible…" onChange={event => updatePlanPrompt(selectedPlanIndex, 'image_prompt', event.target.value)} onBlur={() => { if (dirty) void save(p.scenes, p, true); }}/>
              </label>
              <label className="transcript-prompt-label">MOUVEMENT ET CAMÉRA · MINIMAX H3
                <small>Décrit l’action dans le plan et le mouvement de caméra.</small>
                <textarea value={selectedPlan.scenes[0].video_prompt || ''} placeholder="Mouvements des personnages et de la caméra…" onChange={event => updatePlanPrompt(selectedPlanIndex, 'video_prompt', event.target.value)} onBlur={() => { if (dirty) void save(p.scenes, p, true); }}/>
              </label>
              <button className="outline transcript-delete-plan" onClick={() => void removePlan(selectedPlanIndex)} disabled={busy}><Trash2 size={14}/> Supprimer ce plan</button>
            </> : <div className="transcript-prompt-empty"><Film size={24}/><span>Sélectionnez un plan pour modifier ses prompts.</span></div>}
          </aside>
          </div>
        </section>}
        {tab === 'video' && <section className="video-export-page">
          <div className="story-head"><div><p>Générez un clip unique par plan dans ComfyUI, puis assemblez-les avec la chanson du projet.</p></div><div className="story-actions"><button className="primary" onClick={() => void generateMissingVideos()} disabled={busy || !!generatingPlanKey || !visiblePlans.some(plan => !plan.scenes[0].video_url && !['queued', 'running'].includes(plan.scenes[0].status))}><WandSparkles size={15}/>{generatingPlanKey === '*' ? 'Envoi en cours…' : 'Générer les vidéos manquantes'}</button></div></div>
          <div className="settings-card video-export-card"><div className="video-export-status"><div className="audio-icon"><Film/></div><div><b>État du montage</b><span>{p.audio_url ? `Audio prêt · ${p.duration ? fmt(p.duration) : 'durée non détectée'}` : 'Aucune piste audio'}</span><span>{p.scenes.filter(scene => scene.video_url).length} / {p.scenes.length} séquences vidéo prêtes</span></div></div><p className="settings-note">La vidéo finale peut être générée quand chaque plan possède une vidéo et qu’une piste audio est associée au projet.</p>{p.settings?.video_export?.status === 'running' && <div className="export-progress" role="status" aria-live="polite"><div className="export-progress-heading"><b>{p.settings.video_export.stage || 'Génération de la vidéo finale…'}</b><span>{p.settings.video_export.progress || 0}%</span></div><div className="export-progress-track"><i style={{ width: `${p.settings.video_export.progress || 0}%` }}/></div><small>La page se mettra à jour automatiquement à la fin de la génération.</small></div>}{p.settings?.video_export?.status === 'error' && <p className="export-error" role="alert">{p.settings.video_export.error}</p>}{p.settings?.video_export?.status === 'complete' && p.settings.video_export.export_url && <div className="export-result"><div><b>Vidéo finale prête</b><a href={p.settings.video_export.export_url} download={p.settings.video_export.export_filename || `${p.title} - Vidéo finale.mp4`}> Télécharger le fichier</a></div><video controls playsInline preload="metadata" src={p.settings.video_export.export_url} aria-label="Aperçu de la vidéo musicale finale"/></div>}<button className="primary" onClick={() => void exportVideo()} disabled={busy || exportingVideo || p.settings?.video_export?.status === 'running' || !p.audio_url || p.scenes.length === 0 || p.scenes.some(scene => !scene.video_url)}>{exportingVideo || p.settings?.video_export?.status === 'running' ? <><Film size={16}/> Génération en cours…</> : <><Clapperboard size={16}/> {p.settings?.video_export?.status === 'complete' ? 'Régénérer la vidéo finale' : 'Générer la vidéo finale'}</>}</button></div>
          <div className="settings-card render-settings"><div><b>Rendu vidéo</b><span>Résolution {p.settings.width || 1280}×{p.settings.height || 720} · {p.settings.fps || 24} i/s · un clip par plan, maximum 15 s</span></div></div>
          <div className="video-plan-list" aria-label="Génération vidéo par plan">
            {visiblePlans.map((plan, index) => {
              const ready = !!plan.scenes[0].video_url;
              const running = ['queued', 'running'].includes(plan.scenes[0].status) || (plan.scenes[0].status === 'complete' && !plan.scenes[0].video_url && !!plan.scenes[0].comfy_prompt_id);
              const preview = plan.scenes[0].video_url;
              const reference = plan.scenes[0].image_url;
              return <article className="video-plan-card" key={plan.key}>
                <div className="video-plan-preview">{preview ? <video src={preview} controls preload="metadata" aria-label={`Aperçu vidéo : ${plan.title}`} /> : reference ? <img src={reference} alt={`Image de référence : ${plan.title}`} /> : <div className="video-plan-placeholder"><Film size={23}/><span>Image de référence à créer</span></div>}</div>
              <div className="video-plan-info"><div className="video-plan-title"><div><small>PLAN {String(index + 1).padStart(2, '0')} · {fmt(plan.start)}–{fmt(plan.end)}</small><h3>{plan.title}</h3>{plan.scenes[0].chain_from_previous && <small className="chain-plan-badge">Enchaîné avec le plan précédent</small>}</div><span className={`video-plan-status ${ready ? 'ready' : running ? 'running' : ''}`}>{ready ? 'Prête' : running ? 'Génération en cours' : 'À générer'}</span></div>
                  <p>{plan.scenes[0].video_prompt || plan.scenes[0].description || 'Ajoutez un prompt de mouvement dans l’onglet Plans.'}</p>
                  <button className={ready ? 'outline' : 'primary'} onClick={() => void generatePlan(plan)} disabled={busy || !!generatingPlanKey || running || !comfy?.connected}>{generatingPlanKey === plan.key ? 'Envoi…' : ready ? 'Régénérer la vidéo' : running ? 'Récupération…' : 'Générer la vidéo'} <WandSparkles size={14}/></button>
                </div>
              </article>;
            })}
            {!visiblePlans.length && <div className="empty-card"><Film/><h3>Aucun plan à générer</h3><p>Créez les plans dans l’onglet Plans avant de lancer une génération vidéo.</p></div>}
          </div>
        </section>}

      </>}
      {(message || busy) && <div className="toast" role="status" aria-live="polite">{busy ? 'Traitement en cours…' : message}</div>}
    </main>
    {showCreateModal && <div className="modal-backdrop" onKeyDown={event => { if (event.key === 'Escape' && !busy) setShowCreateModal(false); }} onMouseDown={event => { if (event.target === event.currentTarget && !busy) setShowCreateModal(false); }}>
      <section className="create-modal" role="dialog" aria-modal="true" aria-labelledby="create-project-title">
        <div className="create-modal-heading"><div><div className="eyebrow">NOUVEAU PROJET</div><h2 id="create-project-title">Créer un projet musical</h2><p>Décrivez le thème. Les paroles seront la première étape, puis ACE-Step créera la chanson.</p></div></div>
        <form onSubmit={event => void createProject(event)}>
          <label className="create-field">Titre du projet<input autoFocus required maxLength={120} value={createTitle} onChange={event => { setCreateTitle(event.target.value); setCreateError(''); }} placeholder="Ex. La ville sous les vagues" /></label>
          <label className="create-field">Thème de la chanson et du clip<textarea required maxLength={1000} rows={4} value={createTheme} onChange={event => { setCreateTheme(event.target.value); setCreateError(''); }} placeholder="Résumez l’histoire, les émotions, les personnages et l’univers de la chanson…" /><small>Ce thème guidera l’écriture des paroles, la direction musicale et les futurs plans. {createTheme.length}/1000</small></label>
          {createError && <p className="create-error" role="alert">{createError}</p>}
          <div className="create-modal-actions"><button type="button" className="outline" onClick={() => setShowCreateModal(false)} disabled={busy}>Annuler</button><button type="submit" className="primary" disabled={busy}>{busy ? 'Création…' : 'Créer le projet · étape Paroles'}</button></div>
        </form>
      </section>
    </div>}
    {projectToDelete && <div className="modal-backdrop" onKeyDown={event => { if (event.key === 'Escape' && !deletingProjectId) setProjectToDelete(null); }} onMouseDown={event => { if (event.target === event.currentTarget && !deletingProjectId) setProjectToDelete(null); }}>
      <section className="confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-project-title" aria-describedby="delete-project-description">
        <div className="create-modal-heading"><div><div className="eyebrow">SUPPRESSION DE PROJET</div><h2 id="delete-project-title">Supprimer ce projet ?</h2><p id="delete-project-description">Le projet « {projectToDelete.title} » et tous ses fichiers associés seront supprimés définitivement.</p></div></div>
        <div className="create-modal-actions"><button className="outline" onClick={() => setProjectToDelete(null)} disabled={!!deletingProjectId}>Annuler</button><button className="primary danger-confirm" onClick={() => void deleteProject(projectToDelete)} disabled={!!deletingProjectId}>{deletingProjectId === projectToDelete.id ? 'Suppression…' : 'Supprimer définitivement'}</button></div>
      </section>
    </div>}
    {characterToDelete && <div className="modal-backdrop" onKeyDown={event => { if (event.key === 'Escape' && !deletingCharacterId) setCharacterToDelete(null); }} onMouseDown={event => { if (event.target === event.currentTarget && !deletingCharacterId) setCharacterToDelete(null); }}>
      <section className="confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-character-title" aria-describedby="delete-character-description">
        <div className="create-modal-heading"><div><div className="eyebrow">SUPPRESSION DE PERSONNAGE</div><h2 id="delete-character-title">Supprimer ce personnage ?</h2><p id="delete-character-description">« {characterToDelete.name} » et son image de référence seront supprimés de ce projet.</p></div></div>
        <div className="create-modal-actions"><button className="outline" onClick={() => setCharacterToDelete(null)} disabled={!!deletingCharacterId}>Annuler</button><button className="primary danger-confirm" onClick={() => void deleteCharacter(characterToDelete)} disabled={!!deletingCharacterId}>{deletingCharacterId === characterToDelete.id ? 'Suppression…' : 'Supprimer définitivement'}</button></div>
      </section>
    </div>}
  </div>;
}

createRoot(document.getElementById('root')!).render(<App/>);
