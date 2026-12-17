import { useEffect, useRef, useState } from "react";
import { Alert, AlertTitle, Box, Portal, Slide } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useTranslation } from "react-i18next";
import { dismissNotification, useNotifications, type Notification } from "./notify";

/**
 * Renders the toast stack. Sits above dialogs (theme snackbar layer, which is
 * above the modal layer), at the top centre, so it never covers a dialog's
 * action buttons (the same in English and Arabic).
 *
 * The portal is only mounted while something is showing. A dialog marks the
 * page's other top-level nodes aria-hidden when it opens; a toast portal added
 * after it stays outside that, so screen readers still announce the toast.
 */
export const NotificationHost = () => {
  const items = useNotifications();
  const theme = useTheme();
  if (items.length === 0) return null;

  return (
    <Portal>
      <Box
        sx={{
          position: "fixed",
          top: { xs: 12, sm: 24 },
          right: 12,
          left: 12,
          mx: "auto",
          zIndex: theme.zIndex.snackbar + 10,
          display: "flex",
          flexDirection: "column",
          gap: 1,
          width: { xs: "auto", sm: 400 },
          maxWidth: "calc(100vw - 24px)",
          pointerEvents: "none",
        }}
      >
        {items.map((n) => (
          <Toast key={n.id} item={n} />
        ))}
      </Box>
    </Portal>
  );
};

const Toast = ({ item }: { item: Notification }) => {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  // Auto-hide, paused while the pointer or keyboard focus is on the toast;
  // restarted when the same message is raised again (`bump`).
  useEffect(() => {
    if (item.duration == null || hovered) return;
    timer.current = window.setTimeout(() => dismissNotification(item.id), item.duration);
    return () => window.clearTimeout(timer.current);
  }, [item.id, item.duration, item.bump, hovered]);

  return (
    <Slide in direction="down" appear>
      <Alert
        severity={item.severity}
        variant="filled"
        role={item.severity === "error" || item.severity === "warning" ? "alert" : "status"}
        aria-live={item.severity === "error" ? "assertive" : "polite"}
        onClose={() => dismissNotification(item.id)}
        slotProps={{ closeButton: { title: t("buttons.close"), "aria-label": t("buttons.close") } }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        sx={{
          pointerEvents: "auto",
          boxShadow: 6,
          borderRadius: 2,
          alignItems: "flex-start",
          wordBreak: "break-word",
          whiteSpace: "pre-line",
          "& .MuiAlert-message": { pt: "9px" },
        }}
      >
        {item.title && <AlertTitle sx={{ fontWeight: 700 }}>{item.title}</AlertTitle>}
        {item.message}
      </Alert>
    </Slide>
  );
};
