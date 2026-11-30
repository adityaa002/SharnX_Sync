import { Routes } from '@angular/router';
import { HomePage } from './pages/home/home-page';
import { RoomPage } from './pages/room/room-page';

export const routes: Routes = [
  { path: '', component: HomePage, title: 'SharnX Sync' },
  { path: 'rooms/:roomCode', component: RoomPage, title: 'SharnX Sync Room' },
  // Unknown addresses fall back to the homepage.
  { path: '**', redirectTo: '' },
];
