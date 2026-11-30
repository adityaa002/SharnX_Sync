import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { CreateRoomRequest } from '../../models/room-request';
import { RoomService } from '../../services/room.service';
import { HomePage } from './home-page';

describe('HomePage', () => {
  let fixture: ComponentFixture<HomePage>;
  let page: HTMLElement;
  let createRoom: (request: CreateRoomRequest) => Promise<string>;
  let navigations: string[][];

  beforeEach(async () => {
    createRoom = async () => 'room-code-123';
    navigations = [];
    await TestBed.configureTestingModule({
      providers: [
        {
          provide: RoomService,
          useValue: { createRoom: (request: CreateRoomRequest) => createRoom(request) },
        },
        {
          provide: Router,
          useValue: {
            navigate: (commands: string[]) => {
              navigations.push(commands);
              return Promise.resolve(true);
            },
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(HomePage);
    page = fixture.nativeElement;
    await fixture.whenStable();
  });

  const find = <T extends HTMLElement>(selector: string) => page.querySelector(selector) as T;

  async function type(selector: string, value: string): Promise<void> {
    const input = find<HTMLInputElement>(selector);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function click(selector: string): Promise<void> {
    find(selector).click();
    await fixture.whenStable();
  }

  const showJoinForm = () => click('.mode-switch button:last-child');

  it('starts on the create form', () => {
    expect(find('app-create-room-form').hidden).toBe(false);
    expect(find('app-join-room-form').hidden).toBe(true);
  });

  it('switches to the join form', async () => {
    await showJoinForm();

    expect(find('app-create-room-form').hidden).toBe(true);
    expect(find('app-join-room-form').hidden).toBe(false);
  });

  it('requires a display name to create a room', async () => {
    await type('#create-display-name', '   ');
    await click('app-create-room-form button[type="submit"]');

    expect(find('#create-display-name-error')).not.toBeNull();
    expect(find('.notice').textContent).toBe('');
  });

  it('requires both fields to join a room', async () => {
    await showJoinForm();
    await click('app-join-room-form button[type="submit"]');

    expect(find('#join-room-code-error')).not.toBeNull();
    expect(find('#join-display-name-error')).not.toBeNull();
    expect(find('.notice').textContent).toBe('');
  });

  it('creates a room and opens its editor', async () => {
    await type('#create-display-name', 'Asha');
    await click('app-create-room-form button[type="submit"]');

    expect(navigations).toEqual([['/rooms', 'room-code-123']]);
  });

  it('shows database errors when room creation fails', async () => {
    createRoom = async () => {
      throw new Error('Supabase is unavailable.');
    };
    await type('#create-display-name', 'Asha');
    await click('app-create-room-form button[type="submit"]');

    expect(find('.notice').textContent).toContain('Supabase is unavailable.');
  });

  it('opens the editor for the entered room code', async () => {
    await showJoinForm();
    await type('#join-room-code', 'bzvx8j6gfa');
    await type('#join-display-name', 'Asha');
    await click('app-join-room-form button[type="submit"]');

    expect(navigations).toEqual([['/rooms', 'BZVX8J6GFA']]);
  });
});
