import { html } from 'hono/html';

/** A small page of its own, for places where the web app would be too much. */
export const simplePage = (title: string, body: unknown) => html`<!doctype html>
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="robots" content="noindex" />
      <title>${title}</title>
      <style>
        body {
          max-width: 34rem;
          margin: 0 auto;
          padding: 2rem 1.25rem;
          font: 1.125rem/1.5 system-ui, sans-serif;
          color: #f1efdc;
          background: #0d1f26;
        }
        h1 {
          font-family: ui-monospace, monospace;
          line-height: 1.15;
        }
        a {
          color: #6ff0c0;
        }
        button {
          margin: 0 1rem 1rem 0;
          padding: 0.75rem 1.25rem;
          border: 0;
          font: inherit;
          color: #0d1f26;
          background: #ffd23f;
          cursor: pointer;
        }
      </style>
    </head>
    <body>
      <main>
        <h1>${title}</h1>
        ${body}
      </main>
    </body>
  </html>`;
