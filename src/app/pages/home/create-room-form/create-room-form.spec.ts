import { TestBed } from '@angular/core/testing';
import { CreateRoomRequest } from '../../../models/room-request';
import { CreateRoomForm } from './create-room-form';

describe('CreateRoomForm', () => {
  it('emits the display name without surrounding spaces', async () => {
    const fixture = TestBed.createComponent(CreateRoomForm);
    const requests: CreateRoomRequest[] = [];
    fixture.componentInstance.createRequested.subscribe((request) => requests.push(request));
    await fixture.whenStable();

    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    input.value = '  Asha  ';
    input.dispatchEvent(new Event('input'));
    fixture.nativeElement.querySelector('button').click();

    expect(requests).toEqual([{ displayName: 'Asha' }]);
  });
});
