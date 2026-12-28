import { AppRouter } from './router';
import { HelpProvider } from '../features/help/help-context';

export function App() {
  return (
    <HelpProvider>
      <AppRouter />
    </HelpProvider>
  );
}
