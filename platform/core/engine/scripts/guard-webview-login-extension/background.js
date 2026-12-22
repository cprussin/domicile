// Answers content.js with how many of the login form's pages, and of the
// guard's ordinary ones, the profile's history has. `chrome` is off
// `globalThis` because the linter does not know it.
{
  const visits = async (text) => {
    const found = await globalThis.chrome.history.search({
      startTime: 0,
      text,
    });
    return found.length;
  };

  globalThis.chrome.runtime.onMessage.addListener(
    (_message, _sender, answer) => {
      // A visit is written a moment after its page commits.
      setTimeout(async () => {
        answer({
          login: await visits("mail.example"),
          site: await visits("127.0.0.1"),
        });
      }, 3000);
      return true;
    },
  );
}
