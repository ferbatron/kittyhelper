import { createContext, useContext } from 'react';
import type { Application } from './application';

export const ApplicationContext = createContext<Application | null>(null);

export function useApplication(): Application {
  const value = useContext(ApplicationContext);
  if (!value) throw new Error('ApplicationProvider is missing');
  return value;
}
