import { createContext, useContext } from "react";

export interface ToastContextValue {
  pushToast: (message: string, tone?: "success" | "error") => void;
}

export const ToastContext = createContext<ToastContextValue>({
  pushToast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}
