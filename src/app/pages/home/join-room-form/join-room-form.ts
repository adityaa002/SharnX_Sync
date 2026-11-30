import { Component, inject, input, output } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DISPLAY_NAME_MAX_LENGTH } from '../../../models/display-name';
import { JoinRoomRequest } from '../../../models/room-request';
import { trimmedRequired } from '../../../validators/trimmed-required.validator';

@Component({
  selector: 'app-join-room-form',
  imports: [ReactiveFormsModule],
  templateUrl: './join-room-form.html',
})
export class JoinRoomForm {
  readonly joinRequested = output<JoinRoomRequest>();
  readonly pending = input(false);

  protected readonly maxNameLength = DISPLAY_NAME_MAX_LENGTH;
  protected readonly form = inject(NonNullableFormBuilder).group({
    roomCode: ['', [trimmedRequired]],
    displayName: ['', [trimmedRequired, Validators.maxLength(DISPLAY_NAME_MAX_LENGTH)]],
  });

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const { roomCode, displayName } = this.form.getRawValue();
    this.joinRequested.emit({ roomCode: roomCode.trim(), displayName: displayName.trim() });
  }
}
