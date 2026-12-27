// The files of examples/ whose queries LogBrief brings along as templates.
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

export interface Example {
  id: string;
  title: string;
  /** Its config.example.yaml. */
  text: string;
  /** The queries as written there. */
  queries: unknown[];
}

/** By folder. The generic example is not here: its queries fit only after adapting them. */
export const exampleTitles: Readonly<Record<string, string>> = {
  ipfire: 'IPFire',
  'nginx-proxy-manager': 'Nginx Proxy Manager',
  'pi-hole': 'Pi-hole',
  'home-assistant': 'Home Assistant',
  logins: 'Nextcloud, SSH',
};

let read: Example[] | undefined;

export function examples(): readonly Example[] {
  return (read ??= Object.entries(exampleTitles).flatMap(([id, title]) => {
    let text: string;
    try {
      text = readFileSync(
        new URL(`../examples/${id}/config.example.yaml`, import.meta.url),
        'utf8',
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    return [{ id, title, text, queries: (parse(text) as { queries: unknown[] }).queries }];
  }));
}
