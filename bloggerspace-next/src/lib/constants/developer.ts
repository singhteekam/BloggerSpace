// The developer's name and profiles, in one place.
//
// next.config.ts writes NEXT_PUBLIC_SHOW_DEVELOPER into the code at build time, so with the flag
// off the minifier drops this object: none of it reaches a page or a script sent to a browser.
// Set the variable to "true" and roll out a new build to bring everything back.
export const developer =
  process.env.NEXT_PUBLIC_SHOW_DEVELOPER === "true"
    ? {
        name: "Teekam Singh",
        url: process.env.NEXT_PUBLIC_PORTFOLIO_URL ?? "https://portfolio.singhteekam.in",
        email: "singhteekam.in@gmail.com",
        github: "https://github.com/singhteekam",
        linkedin: "https://linkedin.com/in/singhteekam",
        x: "https://x.com/singhteekam",
      }
    : null;
