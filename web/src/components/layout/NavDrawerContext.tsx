"use client";

import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";

export interface DrawerCloudControls {
  statusText: string;
  dotClass: string;
  showAlertDot: boolean;
  authenticated: boolean;
  onOpenSignIn: () => void;
  onSignOut: () => void;
}

interface NavDrawerContextValue {
  cloudControls: DrawerCloudControls | null;
  setCloudControls: (controls: DrawerCloudControls | null) => void;
}

const NavDrawerContext = createContext<NavDrawerContextValue>({
  cloudControls: null,
  setCloudControls: () => undefined,
});

export function NavDrawerProvider({ children }: { children: ReactNode }) {
  const [cloudControls, setCloudControls] = useState<DrawerCloudControls | null>(null);
  return (
    <NavDrawerContext.Provider value={{ cloudControls, setCloudControls }}>
      {children}
    </NavDrawerContext.Provider>
  );
}

export function useNavDrawerContext() {
  return useContext(NavDrawerContext);
}
