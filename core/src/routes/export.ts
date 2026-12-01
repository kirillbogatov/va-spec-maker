import { Router, type RouterT } from '../router';
import type { Db } from '../sqlite';
import { badRequest } from '../errors';
import { renderMarkdown, renderMarkdownScenario } from '../export/markdown';
import { loadProjectSpec, loadScenarioDoc, parseIntentMode } from '../export/model';
import { parseLang } from '../export/i18n';
import { renderJsonProject, renderJsonScenario } from '../export/json';
import { parseId } from '../validate';
import { resolveProjectChanges, resolveScenarioChanges } from '../scenario-changes';

/** Библиотека docx тяжёлая: в браузере она грузится отдельным чанком только при выгрузке в Word. */
const docx = () => import('../export/docx');

/** Машиночитаемая спецификация — отдельное расширение, чтобы не путать с JSON-копией проекта. */
const JSON_EXT = 'spec.json';
const JSON_TYPE = 'application/json; charset=utf-8';
const FORMAT_ERROR = 'Параметр format должен быть md, docx или json';
const fileExt = (format: string) => (format === 'json' ? JSON_EXT : format);

const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function exportRouter(db: Db): RouterT {
  const r = Router();

  r.get('/scenarios/:id/export', async (req, res) => {
    const id = parseId(req.params.id);
    const format = req.query.format;
    if (format !== 'md' && format !== 'docx' && format !== 'json') throw badRequest(FORMAT_ERROR);
    // Документ описывает один сценарий; вкладки отражаются только в State transitions
    const lang = parseLang(req.query.lang);
    const doc = loadScenarioDoc(db, id, lang);
    doc.spec.intentMode = parseIntentMode(req.query.intentMode);
    const name = (db.prepare('SELECT name FROM scenarios WHERE id = ?').get(id) as { name: string }).name;
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}.${fileExt(format)}`);
    if (format === 'json') {
      const projectName = (db.prepare('SELECT p.name FROM projects p JOIN scenarios s ON s.project_id = p.id WHERE s.id = ?').get(id) as { name: string }).name;
      const output = JSON.stringify(renderJsonScenario(doc, projectName, lang), null, 2);
      resolveScenarioChanges(db, id);
      res.type(JSON_TYPE).send(output);
    } else if (format === 'md') {
      const output = renderMarkdownScenario(doc, date, lang);
      resolveScenarioChanges(db, id);
      res.type('text/markdown; charset=utf-8').send(output);
    } else {
      const output = await (await docx()).renderDocxScenario(doc, name, lang);
      resolveScenarioChanges(db, id);
      res.type(DOCX_TYPE).send(output);
    }
  });

  /** Markdown сценария для предпросмотра на странице (без заголовка attachment). */
  r.get('/scenarios/:id/preview', (req, res) => {
    const lang = parseLang(req.query.lang);
    const doc = loadScenarioDoc(db, parseId(req.params.id), lang);
    doc.spec.intentMode = parseIntentMode(req.query.intentMode);
    res.type('text/markdown; charset=utf-8').send(renderMarkdownScenario(doc, new Date().toISOString().slice(0, 10), lang));
  });

  /** Все сценарии проекта одним документом. */
  r.get('/projects/:pid/export', async (req, res) => {
    const lang = parseLang(req.query.lang);
    const spec = loadProjectSpec(db, parseId(req.params.pid), lang);
    spec.intentMode = parseIntentMode(req.query.intentMode);
    const format = req.query.format;
    if (format !== 'md' && format !== 'docx' && format !== 'json') throw badRequest(FORMAT_ERROR);
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(spec.project.name)}.${fileExt(format)}`);
    if (format === 'json') {
      const output = JSON.stringify(renderJsonProject(spec, lang), null, 2);
      resolveProjectChanges(db, parseId(req.params.pid));
      res.type(JSON_TYPE).send(output);
    } else if (format === 'md') {
      const output = renderMarkdown(spec, date, lang);
      resolveProjectChanges(db, parseId(req.params.pid));
      res.type('text/markdown; charset=utf-8').send(output);
    } else {
      const output = await (await docx()).renderDocx(spec, date, lang);
      resolveProjectChanges(db, parseId(req.params.pid));
      res.type(DOCX_TYPE).send(output);
    }
  });

  return r;
}
