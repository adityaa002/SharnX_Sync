import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import loader from '@monaco-editor/loader';
import type * as Monaco from 'monaco-editor';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  MAX_CHAT_MESSAGE_LENGTH,
  MAX_ROOM_FILE_SIZE,
  RoomService,
} from '../../services/room.service';
import type { RoomFile, RoomMember, RoomMessage, RoomVersion } from '../../services/room.service';

type WorkspacePane = 'editor' | 'compare' | 'files' | 'chat';

@Component({
  selector: 'app-room-page',
  templateUrl: './room-page.html',
  styleUrl: './room-page.css',
})
export class RoomPage implements AfterViewInit, OnDestroy {
  @ViewChild('editorHost') private editorHost?: ElementRef<HTMLDivElement>;
  @ViewChild('diffHost') private diffHost?: ElementRef<HTMLDivElement>;

  protected readonly roomCode =
    inject(ActivatedRoute).snapshot.paramMap.get('roomCode')?.toUpperCase() ?? '';
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly syncStatus = signal('Connecting...');
  protected readonly hostDisplayName = signal('');
  protected readonly activePane = signal<WorkspacePane>('editor');
  protected readonly participants = signal<RoomMember[]>([]);
  protected readonly versions = signal<RoomVersion[]>([]);
  protected readonly selectedVersionId = signal('');
  protected readonly messages = signal<RoomMessage[]>([]);
  protected readonly chatDraft = signal('');
  protected readonly files = signal<RoomFile[]>([]);
  protected readonly snapshotTitle = signal('Checkpoint');
  protected readonly savingSnapshot = signal(false);
  protected readonly sendingMessage = signal(false);
  protected readonly uploadingFile = signal(false);
  protected readonly maxFileSize = MAX_ROOM_FILE_SIZE;
  protected readonly maxMessageLength = MAX_CHAT_MESSAGE_LENGTH;

  private readonly roomService = inject(RoomService);
  private readonly displayName = this.getDisplayName();
  private channel?: RealtimeChannel;
  private editor?: Monaco.editor.IStandaloneCodeEditor;
  private diffEditor?: Monaco.editor.IStandaloneDiffEditor;
  private diffOriginalModel?: Monaco.editor.ITextModel;
  private monaco?: typeof import('monaco-editor');
  private saveTimer?: number;
  private applyingRemoteContent = false;
  private latestRemoteContent: string | null = null;
  private latestLocalContent = '';
  private saveQueue: Promise<void> = Promise.resolve();
  private memberId = '';
  private destroyed = false;

  async ngAfterViewInit(): Promise<void> {
    try {
      const session = await this.roomService.openRoom(this.roomCode, this.displayName, {
        onContentChange: (content) => this.applyRemoteContent(content),
        onMessage: (message) => this.addMessages([message]),
        onParticipantsChange: (members) => this.participants.set(members),
        onFilesChange: () => void this.reloadFiles(),
        onSnapshotsChange: () => void this.reloadSnapshots(),
      });
      this.channel = session.channel;
      this.memberId = session.userId;
      this.hostDisplayName.set(session.room.host_display_name);
      void this.loadWorkspaceExtras();

      loader.config({
        paths: { vs: new URL('assets/monaco/vs', document.baseURI).toString() },
      });
      const monaco = await loader.init();
      this.monaco = monaco;
      const editorHost = this.editorHost?.nativeElement;
      const diffHost = this.diffHost?.nativeElement;
      if (!editorHost || !diffHost) throw new Error('Editor workspace is unavailable.');

      const editor = monaco.editor.create(editorHost, {
        value: session.room.code_content,
        language: 'javascript',
        theme: 'vs-dark',
        automaticLayout: true,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        fontSize: 14,
      });
      this.editor = editor;
      editor.onDidChangeModelContent(() => {
        if (!this.applyingRemoteContent) this.scheduleSave(editor.getValue());
      });
      this.diffEditor = monaco.editor.createDiffEditor(diffHost, {
        theme: 'vs-dark',
        automaticLayout: true,
        readOnly: true,
        minimap: { enabled: false },
        renderSideBySide: true,
      });
      this.refreshDiff();

      this.loading.set(false);
      this.syncStatus.set(`Connected as ${this.displayName}`);
      if (this.latestRemoteContent !== null) {
        this.applyRemoteContent(this.latestRemoteContent);
      }
    } catch (error) {
      this.loading.set(false);
      this.error.set(error instanceof Error ? error.message : 'Could not open this room.');
      if (this.channel) {
        await this.roomService.closeRoom(this.channel);
        this.channel = undefined;
      }
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.saveTimer !== undefined) window.clearTimeout(this.saveTimer);
    this.editor?.dispose();
    this.diffEditor?.dispose();
    this.diffOriginalModel?.dispose();
    if (this.channel) void this.roomService.closeRoom(this.channel);
  }

  protected setPane(pane: WorkspacePane): void {
    this.activePane.set(pane);
    if (pane === 'compare') {
      window.setTimeout(() => this.diffEditor?.layout(), 0);
    }
  }

  protected selectVersion(event: Event): void {
    const id = (event.target as HTMLSelectElement).value;
    this.selectedVersionId.set(id);
    this.refreshDiff();
  }

  protected onSnapshotTitleInput(event: Event): void {
    this.snapshotTitle.set((event.target as HTMLInputElement).value);
  }

  protected async saveSnapshot(): Promise<void> {
    const title = this.snapshotTitle().trim();
    const content = this.editor?.getValue();
    if (!title || content === undefined) {
      this.actionError.set('Enter a name for this snapshot.');
      return;
    }

    this.savingSnapshot.set(true);
    this.actionError.set('');
    try {
      if (!this.channel) return;
      const { version: snapshot, deliveredLive } = await this.roomService.createSnapshot(
        this.roomCode,
        title,
        content,
        this.channel,
      );
      this.versions.update((versions) => [snapshot, ...versions]);
      this.selectedVersionId.set(snapshot.id);
      this.snapshotTitle.set('Checkpoint');
      this.refreshDiff();
      this.syncStatus.set(
        deliveredLive
          ? 'Snapshot saved. Open Compare to view the diff.'
          : 'Snapshot saved, but collaborators may need to refresh.',
      );
    } catch (error) {
      this.actionError.set(this.errorMessage(error));
    } finally {
      this.savingSnapshot.set(false);
    }
  }

  protected onChatInput(event: Event): void {
    this.chatDraft.set((event.target as HTMLInputElement).value);
  }

  protected async sendMessage(input?: HTMLInputElement): Promise<void> {
    const body = this.chatDraft().trim();
    if (!body || !this.channel || this.sendingMessage()) return;

    this.sendingMessage.set(true);
    this.actionError.set('');
    try {
      const result = await this.roomService.sendMessage(
        this.roomCode,
        this.displayName,
        body,
        this.channel,
      );
      this.addMessages([result.message]);
      this.chatDraft.set('');
      if (input) input.value = '';
      if (!result.deliveredLive) {
        this.actionError.set('Message saved, but live delivery to other participants failed.');
      }
    } catch (error) {
      this.actionError.set(this.errorMessage(error));
    } finally {
      this.sendingMessage.set(false);
    }
  }

  protected async uploadFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.uploadingFile.set(true);
    this.actionError.set('');
    try {
      if (!this.channel) return;
      const { file: sharedFile, deliveredLive } = await this.roomService.uploadFile(
        this.roomCode,
        file,
        this.channel,
      );
      this.files.update((files) => [sharedFile, ...files]);
      if (!deliveredLive)
        this.actionError.set('File shared, but collaborators may need to refresh.');
    } catch (error) {
      this.actionError.set(this.errorMessage(error));
    } finally {
      this.uploadingFile.set(false);
      input.value = '';
    }
  }

  protected async downloadFile(file: RoomFile): Promise<void> {
    try {
      const blob = await this.roomService.downloadFile(file.storage_path);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.file_name;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      this.actionError.set(this.errorMessage(error));
    }
  }

  protected async deleteFile(file: RoomFile): Promise<void> {
    this.actionError.set('');
    try {
      if (!this.channel) return;
      const deliveredLive = await this.roomService.deleteFile(file, this.channel);
      this.files.update((files) => files.filter((entry) => entry.id !== file.id));
      if (!deliveredLive)
        this.actionError.set('File removed, but collaborators may need to refresh.');
    } catch (error) {
      this.actionError.set(this.errorMessage(error));
    }
  }

  protected formatFileSize(size: number): string {
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  protected formatTime(timestamp: string): string {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  protected isOwnFile(file: RoomFile): boolean {
    return file.created_by === this.memberId;
  }

  protected async copyRoomCode(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.roomCode);
      this.syncStatus.set('Room code copied.');
    } catch {
      this.syncStatus.set('Could not copy the room code. Select and copy it manually.');
    }
  }

  private scheduleSave(content: string): void {
    this.latestLocalContent = content;
    this.syncStatus.set('Unsaved changes...');
    if (this.saveTimer !== undefined) window.clearTimeout(this.saveTimer);

    this.saveTimer = window.setTimeout(() => {
      const channel = this.channel;
      if (!channel) return;
      this.syncStatus.set('Saving changes...');
      this.saveQueue = this.saveQueue
        .then(() => this.roomService.saveRoomContent(this.roomCode, content, channel))
        .then(() => {
          if (this.latestLocalContent === content) this.syncStatus.set('All changes saved.');
        })
        .catch((error: unknown) => {
          this.syncStatus.set(`Sync failed: ${this.errorMessage(error)}`);
        });
    }, 350);
  }

  private applyRemoteContent(content: string): void {
    this.latestRemoteContent = content;
    if (!this.editor || this.editor.getValue() === content) return;

    this.applyingRemoteContent = true;
    const position = this.editor.getPosition();
    this.editor.setValue(content);
    if (position) this.editor.setPosition(position);
    this.applyingRemoteContent = false;
    this.syncStatus.set('Live update received.');
  }

  private addMessages(incoming: RoomMessage[]): void {
    const messages = new Map(this.messages().map((message) => [message.id, message]));
    for (const message of incoming) messages.set(message.id, message);
    this.messages.set(
      [...messages.values()].sort((a, b) => a.created_at.localeCompare(b.created_at)),
    );
  }

  private async reloadFiles(): Promise<void> {
    try {
      this.files.set(await this.roomService.loadFiles(this.roomCode));
    } catch (error) {
      this.actionError.set(this.errorMessage(error));
    }
  }

  private async loadWorkspaceExtras(): Promise<void> {
    const results = await Promise.allSettled([
      this.roomService.loadSnapshots(this.roomCode),
      this.roomService.loadMessages(this.roomCode),
      this.roomService.loadFiles(this.roomCode),
    ]);
    if (this.destroyed) return;

    const failures: string[] = [];
    const [snapshots, messages, files] = results;
    if (snapshots.status === 'fulfilled') {
      this.versions.set(snapshots.value);
      if (snapshots.value.length && !this.selectedVersionId()) {
        this.selectedVersionId.set(snapshots.value[0].id);
      }
      this.refreshDiff();
    } else {
      failures.push(`Checkpoints: ${this.errorMessage(snapshots.reason)}`);
    }

    if (messages.status === 'fulfilled') this.addMessages(messages.value);
    else failures.push(`Chat: ${this.errorMessage(messages.reason)}`);

    if (files.status === 'fulfilled') this.files.set(files.value);
    else failures.push(`Files: ${this.errorMessage(files.reason)}`);

    this.actionError.set(failures.join(' '));
  }

  private async reloadSnapshots(): Promise<void> {
    try {
      const versions = await this.roomService.loadSnapshots(this.roomCode);
      this.versions.set(versions);
      if (!versions.some((version) => version.id === this.selectedVersionId())) {
        this.selectedVersionId.set(versions[0]?.id ?? '');
      }
      this.refreshDiff();
    } catch (error) {
      this.actionError.set(this.errorMessage(error));
    }
  }

  private refreshDiff(): void {
    if (!this.diffEditor || !this.editor || !this.monaco) return;
    const selected = this.versions().find((version) => version.id === this.selectedVersionId());
    const monacoModel = this.editor.getModel();
    this.diffEditor.setModel(null);
    this.diffOriginalModel?.dispose();
    this.diffOriginalModel = undefined;

    if (!selected || !monacoModel) {
      return;
    }

    this.diffOriginalModel = this.monaco.editor.createModel(selected.code_content, 'javascript');
    this.diffEditor.setModel({
      original: this.diffOriginalModel,
      modified: monacoModel,
    });
  }

  private getDisplayName(): string {
    const navigationState = (history.state ?? {}) as { displayName?: unknown };
    return typeof navigationState.displayName === 'string' ? navigationState.displayName : 'Guest';
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Unexpected error.';
  }
}
