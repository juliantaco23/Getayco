import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App.jsx';

describe('App', () => {
  it('muestra la pantalla base en español', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Base del proyecto' })).toBeInTheDocument();
    expect(screen.getByText('Getayco')).toBeInTheDocument();
  });
});
