self.addEventListener("push", function (event) {
  if (!event.data) return;

  let payload = {
    title: "GCP ACADEMY",
    body: "Você tem uma nova notificação.",
    url: "/membros",
  };

  try {
    payload = Object.assign(payload, event.data.json());
  } catch {
    payload.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/images/gcp-academy-logo.png",
      badge: "/images/gcp-academy-logo.png",
      data: { url: payload.url || "/membros" },
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/membros";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (clientList) {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if (client.url.includes(targetUrl) && "focus" in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
