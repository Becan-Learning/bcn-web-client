/* Page reload: in its own file so the test can replace it (jsdom does not reload). Used when the second attempt does not heal on the same page (`needsPageReload`). */
export const reloadPage = () => window.location.reload();
