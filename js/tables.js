// Standings table (used by league and match pages).
import { html, img, formPills } from './ui.js';

export function standingsTable(table, { highlight = [], compact = false } = {}) {
  const hl = new Set(highlight.map(Number));
  return html`<div class="tbl-wrap">
    ${table.name ? html`<div class="tbl-title">${table.name}</div>` : ''}
    <table class="tbl ${compact ? 'compact' : ''}">
      <thead><tr>
        <th class="pos">#</th><th class="tm">الفريق</th><th>لعب</th><th>ف</th><th>ت</th><th>خ</th>
        <th class="xs">له</th><th class="xs">عليه</th><th>+/-</th><th class="pts">نقاط</th>${compact ? '' : html`<th class="frm">آخر 5</th>`}
      </tr></thead>
      <tbody>
        ${table.rows.map((r) => html`<tr class="${hl.has(r.team.id) ? 'hl' : ''}" style="${r.zone ? `--zone:${r.zone.color}` : ''}">
          <td class="pos"><span class="${r.zone ? 'z' : ''}">${r.position}</span></td>
          <td class="tm"><a href="#/team/${r.team.id}">${img(r.team.logo, r.team.name)}<span>${r.team.name}</span></a></td>
          <td>${r.played}</td><td>${r.won}</td><td>${r.drawn}</td><td>${r.lost}</td>
          <td class="xs">${r.gf}</td><td class="xs">${r.ga}</td>
          <td class="ltr ${r.gd > 0 ? 'pos-gd' : r.gd < 0 ? 'neg-gd' : ''}">${r.gd > 0 ? `+${r.gd}` : r.gd}</td>
          <td class="pts">${r.points}${r.deducted ? html`<sup title="خصم نقاط">*</sup>` : ''}</td>
          ${compact ? '' : html`<td class="frm">${formPills(r.form)}</td>`}
        </tr>`)}
      </tbody>
    </table>
    ${table.zones?.length ? html`<div class="zones">${table.zones.map((z) => html`<span><i style="background:${z.color}"></i>${z.name}</span>`)}</div>` : ''}
  </div>`;
}
