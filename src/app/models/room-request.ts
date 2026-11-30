/** What a visitor submits to open a new room. */
export interface CreateRoomRequest {
  displayName: string;
}

/** What a visitor submits to enter an existing room. */
export interface JoinRoomRequest {
  displayName: string;
  roomCode: string;
}
