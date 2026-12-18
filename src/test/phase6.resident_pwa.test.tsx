import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ResidentFoodPage } from '@resident/pages/ResidentFoodPage';

vi.mock('@shared/contexts/AuthContext', () => ({
  useAuth: () => ({
    activeTenant: { id: 't-1', name: 'Sunrise Hostel', settings: {} },
    user: { id: 'u-res-1' },
    profile: { full_name: 'Riya Patel' },
    isPreviewMode: false,
  }),
}));

vi.mock('@resident/hooks/useResidentContext', () => ({
  useResidentContext: () => ({
    isLoading: false,
    data: {
      id: 'res-1',
      resident_code: 'RES-2026-0001',
      full_name: 'Riya Patel',
      allocations: [],
      guardians: [],
    },
  }),
}));

describe('Phase 6 — Resident Mobile-First PWA UI', () => {
  it('renders one-tap Eating and Skip Meal actions for Breakfast, Lunch, Evening Snacks, and Dinner', () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ResidentFoodPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByText('Breakfast')).toBeInTheDocument();
    expect(screen.getByText('Lunch')).toBeInTheDocument();
    expect(screen.getByText('Evening Snacks')).toBeInTheDocument();
    expect(screen.getByText('Dinner')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /I'm Eating/i })).toHaveLength(4);
    expect(screen.getAllByRole('button', { name: /Skip Meal/i })).toHaveLength(4);
  });
});
