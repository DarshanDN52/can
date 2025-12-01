import { render, screen } from '@testing-library/react';
import App from './App';

test('renders can bus monitor', () => {
  render(<App />);
  const headerElement = screen.getByText(/CAN Bus Monitor/i);
  expect(headerElement).toBeInTheDocument();
});
