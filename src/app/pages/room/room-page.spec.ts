import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { RoomService } from '../../services/room.service';
import { RoomPage } from './room-page';

describe('RoomPage', () => {
  let fixture: ComponentFixture<RoomPage>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => 'AB2345CDEF' } } },
        },
        {
          provide: RoomService,
          useValue: {
            openRoom: async () => {
              throw new Error('Room not found. Check the room code and try again.');
            },
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RoomPage);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  });

  it('explains when a room code does not match an existing room', () => {
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'Room not found.',
    );
  });
});
