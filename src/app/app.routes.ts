import { Routes } from '@angular/router';
import { HomePage } from './pages/home/home-page';

export const routes: Routes = [
  { path: '', component: HomePage, title: 'SharnX Sync' },
  // Unknown addresses fall back to the homepage.
  { path: '**', redirectTo: '' },
];
