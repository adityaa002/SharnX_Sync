import { Component, inject, input, output } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DISPLAY_NAME_MAX_LENGTH } from '../../../models/display-name';
import { CreateRoomRequest } from '../../../models/room-request';
import { trimmedRequired } from '../../../validators/trimmed-required.validator';

@Component({
  selector: 'app-create-room-form',
  imports: [ReactiveFormsModule],
  templateUrl: './create-room-form.html',
})
export class CreateRoomForm {
  readonly createRequested = output<CreateRoomRequest>();
  readonly pending = input(false);

  protected readonly maxNameLength = DISPLAY_NAME_MAX_LENGTH;
  protected readonly form = inject(NonNullableFormBuilder).group({
    displayName: ['', [trimmedRequired, Validators.maxLength(DISPLAY_NAME_MAX_LENGTH)]],
  });

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const { displayName } = this.form.getRawValue();
    this.createRequested.emit({ displayName: displayName.trim() });
  }
}
