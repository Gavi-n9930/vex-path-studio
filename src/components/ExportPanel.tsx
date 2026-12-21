import { useRef, useState } from 'react';
import { CheckCircleIcon, DownloadIcon, UploadIcon, WarningIcon } from './Icons.tsx';
import { parseProjectJson } from '../engine/exporter.ts';
import type {
  ExportFormat,
  ExportOptions,
  ProjectFile,
} from '../engine/types.ts';

interface ExportPanelProps {
  format: ExportFormat;
  onChangeFormat: (f: ExportFormat) => void;
  options: ExportOptions;
  onChangeOptions: (opts: ExportOptions) => void;
  outputText: string;
  onImportProject: (project: ProjectFile) => void;
  routineSlug: string;
}

const FORMAT_LABELS: { id: ExportFormat; label: string; ext: string }[] = [
  { id: 'simplified-v5', label: 'Simplified V5', ext: 'cpp' },
  { id: 'lemlib', label: 'LemLib', ext: 'cpp' },
  { id: 'jar-vexcode', label: 'JAR / VEXcode', ext: 'cpp' },
  { id: 'json', label: 'JSON Project', ext: 'json' },
];

export function ExportPanel({
  format,
  onChangeFormat,
  options,
  onChangeOptions,
  outputText,
  onImportProject,
  routineSlug,
}: ExportPanelProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const lines = outputText.split('\n');
  const currentExt = FORMAT_LABELS.find((f) => f.id === format)?.ext ?? 'txt';

  const handleDownload = () => {
    const mime = format === 'json' ? 'application/json' : 'text/plain;charset=utf-8';
    const blob = new Blob([outputText], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${routineSlug}-${format}.${currentExt}`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus({ kind: 'ok', text: `Downloaded ${routineSlug}-${format}.${currentExt}.` });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseProjectJson(text);
      if (!parsed.ok) {
        setStatus({ kind: 'err', text: parsed.error });
        return;
      }
      onImportProject(parsed.project);
      setStatus({
        kind: 'ok',
        text: `Imported "${parsed.project.routine.name}" for ${parsed.project.drivetrain.robotName}.`,
      });
    } catch {
      setStatus({ kind: 'err', text: 'Could not read the selected file.' });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="page-stack">
      <div className="field-header-bar">
        <div className="segmented" role="group" aria-label="Export format">
          {FORMAT_LABELS.map((item) => (
            <button
              key={item.id}
              id={`btn-format-${item.id}`}
              type="button"
              aria-pressed={format === item.id}
              onClick={() => {
                onChangeFormat(item.id);
                setStatus(null);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            onChange={handleFileChange}
          />
          <button
            id="btn-import-json"
            type="button"
            className="btn btn--neutral btn--sm"
            onClick={() => fileRef.current?.click()}
          >
            <UploadIcon width={14} height={14} />
            <span>Import JSON</span>
          </button>
          <button
            id="btn-download-export"
            type="button"
            className="btn btn--tinted btn--sm"
            onClick={handleDownload}
          >
            <DownloadIcon width={14} height={14} />
            <span>Download File</span>
          </button>
        </div>
      </div>

      {status && (
        <div
          className={`inline-banner ${status.kind === 'ok' ? 'inline-banner--ok' : 'inline-banner--err'}`}
          role="status"
        >
          {status.kind === 'ok' ? (
            <CheckCircleIcon width={15} height={15} />
          ) : (
            <WarningIcon width={15} height={15} />
          )}
          <span>{status.text}</span>
        </div>
      )}

      {format !== 'json' && (
        <section aria-label="Export code options">
          <div className="section-header">
            <h2 className="section-title">Generator Options</h2>
          </div>
          <div className="grouped-list">
            <div className="list-row">
              <label htmlFor="export-fn-name" className="list-row-label">
                Function Name
              </label>
              <input
                id="export-fn-name"
                type="text"
                className="field-input field-input--wide"
                value={options.functionName}
                onChange={(e) => onChangeOptions({ ...options, functionName: e.target.value })}
              />
            </div>

            {format === 'lemlib' && (
              <>
                <div className="list-row">
                  <label htmlFor="export-lookahead" className="list-row-label">
                    Lookahead Distance (in)
                  </label>
                  <input
                    id="export-lookahead"
                    type="number"
                    className="field-input field-input--num"
                    min={4}
                    max={30}
                    step={1}
                    value={options.lookaheadIn}
                    onChange={(e) =>
                      onChangeOptions({ ...options, lookaheadIn: Number(e.target.value) || 12 })
                    }
                  />
                </div>
                <div className="list-row">
                  <label htmlFor="export-timeout" className="list-row-label">
                    Follow Timeout (ms)
                  </label>
                  <input
                    id="export-timeout"
                    type="number"
                    className="field-input field-input--num"
                    min={500}
                    max={15000}
                    step={250}
                    value={options.timeoutMs}
                    onChange={(e) =>
                      onChangeOptions({ ...options, timeoutMs: Number(e.target.value) || 4000 })
                    }
                  />
                </div>
              </>
            )}

            <div className="list-row">
              <span className="list-row-label">Include Comments</span>
              <button
                id="export-comments-switch"
                type="button"
                role="switch"
                className="switch"
                aria-checked={options.includeComments}
                aria-label="Include explanatory comments in exported code"
                onClick={() =>
                  onChangeOptions({ ...options, includeComments: !options.includeComments })
                }
              />
            </div>
          </div>
        </section>
      )}

      <section aria-label="Generated code output">
        <div className="section-header">
          <h2 className="section-title">
            Generated Output ({lines.length} lines)
          </h2>
          <span className="list-row-sub">
            {format === 'simplified-v5' && 'Matches Gavi-n9930/Simplified-V5-Templatee API'}
            {format === 'lemlib' && 'PROS LemLib Pure Pursuit'}
            {format === 'jar-vexcode' && 'JAR-Template / VEXcode Odometry'}
            {format === 'json' && 'Portable project schema v1'}
          </span>
        </div>

        <div className="code-viewer" role="region" aria-label="Code preview">
          {lines.map((line, i) => (
            <div key={i} className="code-line">
              <span className="code-line-num">{i + 1}</span>
              <span className="code-line-text">{line || ' '}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
