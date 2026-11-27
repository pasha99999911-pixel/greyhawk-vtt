import { useState } from 'react';
import type { SheetEdition } from '@greyhawk/shared';
import {
  Check,
  FileText,
  LayoutGrid,
  Loader2,
  LogIn,
  Moon,
  Plus,
  Printer,
  ScrollText,
  Trash2,
  Upload,
  Users
} from 'lucide-react';
import { useUiStore } from '../../stores/uiStore';
import { ClassicSheetView } from './classic/ClassicSheetView';
import { InteractiveSheetView } from './InteractiveSheetView';
import { SheetModals } from './modals/SheetModals';
import { PartySheetsManagerModal } from './PartySheetsManagerModal';
import type { SheetModalState } from './sheetHelpers';
import { useCharacterSheet } from './useCharacterSheet';
import '../../styles/sheet-interactive.css';

export function CharacterSheetView() {
  const [modal, setModal] = useState<SheetModalState>(null);
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const setLoginModalOpen = useUiStore((s) => s.setLoginModalOpen);

  const {
    authLoading,
    isAuthenticated,
    isDm,
    viewer,
    isLoadingSheets,
    accessibleSheets,
    summaryOnlySheets,
    selectedSheetId,
    setSelectedSheetId,
    char,
    derived,
    avatarUrl,
    editable,
    saveStatus,
    viewMode,
    setViewMode,
    spellIndex,
    resolvedSpells,
    updateChar,
    flushSave,
    createNewSheet,
    importLssFromJson,
    exportCurrentJson,
    deleteCurrentSheet,
    uploadPortrait,
    rollFormula,
    openLocalDemo
  } = useCharacterSheet();

  if (authLoading || (isAuthenticated && isLoadingSheets && !char)) {
    return (
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <Loader2 size={18} />
        <span>Загрузка листа персонажа...</span>
      </div>
    );
  }

  // Guest state (not signed in & no local demo open)
  if (!isAuthenticated && !char) {
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <ScrollText size={22} />
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.3rem', margin: 0 }}>
            Лист персонажа LSS (2014 / 2024)
          </h1>
        </div>
        <p className="sheet-muted" style={{ margin: 0 }}>
          Войдите под аккаунтом игрока или Мастера, чтобы загружать и синхронизировать листы персонажей с базой данных,
          либо откройте локальный тестовый лист для просмотра и печати A4.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setLoginModalOpen(true)}
          >
            <LogIn size={15} />
            Войти в аккаунт
          </button>
          <button type="button" className="btn" onClick={() => void openLocalDemo()}>
            <Plus size={15} />
            Открыть тестовый лист (локально)
          </button>
        </div>
      </div>
    );
  }

  // Signed in, but no sheets exist yet
  if (!char || !derived) {
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <ScrollText size={22} />
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.3rem', margin: 0 }}>
            Листы персонажей
          </h1>
        </div>
        <p className="sheet-muted" style={{ margin: 0 }}>
          У вас пока нет сохранённых персонажей. Создайте чистый лист D&amp;D 5e (2014/2024) или импортируйте JSON из Long Story Short.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void createNewSheet({ edition: '2014' })}
          >
            <Plus size={15} />
            Создать лист (2014)
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void createNewSheet({ edition: '2024' })}
          >
            <Plus size={15} />
            Создать лист (2024)
          </button>
        </div>
      </div>
    );
  }

  const edition = derived.sheetEdition;
  const setEdition = (next: SheetEdition) => {
    if (!editable || next === edition) return;
    updateChar(
      (c) => {
        c.lss.edition = next;
        c.lss.sheetEdition = next;
      },
      { immediate: true }
    );
  };

  const handleDelete = () => {
    const name = char.lss.data.name?.value || 'персонажа';
    if (window.confirm(`Удалить лист «${name}»? Это действие необратимо.`)) {
      void deleteCurrentSheet();
    }
  };

  const handleQuickPrint = () => {
    if (viewMode !== 'classic') {
      setViewMode('classic');
      window.setTimeout(() => window.print(), 180);
    } else {
      window.print();
    }
  };

  const saveLabel =
    saveStatus === 'saving'
      ? 'Сохранение...'
      : saveStatus === 'dirty'
        ? 'Есть правки'
        : saveStatus === 'saved'
          ? 'Сохранено'
          : saveStatus === 'error'
            ? 'Ошибка сохранения'
            : isAuthenticated
              ? 'Синхронизировано'
              : 'Локально';

  return (
    <div className="sheet-root">
      {/* Main Sheet Toolbar */}
      <div className="sheet-toolbar no-print">
        <div className="sheet-tb-group">
          {accessibleSheets.length > 0 && (
            <select
              className="input sheet-char-select"
              value={selectedSheetId ?? char.id}
              onChange={(e) => setSelectedSheetId(e.target.value)}
              aria-label="Выбор персонажа"
            >
              {accessibleSheets.map((s) => {
                const isOwn = viewer && s.accountId === viewer.id;
                return (
                  <option key={s.id} value={s.id}>
                    {s.summary.name || 'Без имени'} ({s.summary.charClass || 'Класс'} {s.summary.level})
                    {isDm && !isOwn ? ' [Игрок]' : ''}
                  </option>
                );
              })}
            </select>
          )}

          {(isDm || viewer?.permissions.capabilities.editOwnSheet !== false) && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void createNewSheet({ edition })}
              title="Создать новый лист персонажа"
            >
              <Plus size={14} />
              Новый
            </button>
          )}

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setModal({ type: 'importExport' })}
            title="Импорт / Экспорт LSS JSON v2"
          >
            <Upload size={14} />
            JSON
          </button>

          {isAuthenticated && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setPartyModalOpen(true)}
              title={isDm ? 'Листы всех игроков и заметки Мастера' : 'Листы партии'}
            >
              <Users size={14} />
              Партия
            </button>
          )}

          {editable && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleDelete}
              title="Удалить текущий лист"
              aria-label="Удалить лист"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>

        <div className="sheet-tb-group">
          {/* Interactive vs Classic A4 Switcher */}
          <div className="sheet-seg-tabs" role="tablist" aria-label="Режим отображения листа">
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'interactive' ? 'btn-primary' : ''}`}
              onClick={() => setViewMode('interactive')}
            >
              <LayoutGrid size={14} />
              Цифровой
            </button>
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'classic' ? 'btn-primary' : ''}`}
              onClick={() => setViewMode('classic')}
            >
              <FileText size={14} />
              Классический A4
            </button>
          </div>

          {/* 2014 / 2024 Edition Switcher */}
          <div className="sheet-seg-tabs" role="tablist" aria-label="Редакция правил">
            <button
              type="button"
              className={`btn btn-sm ${edition === '2014' ? 'btn-gold' : ''}`}
              disabled={!editable}
              onClick={() => setEdition('2014')}
            >
              2014
            </button>
            <button
              type="button"
              className={`btn btn-sm ${edition === '2024' ? 'btn-gold' : ''}`}
              disabled={!editable}
              onClick={() => setEdition('2024')}
            >
              2024
            </button>
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setModal({ type: 'rest' })}
            title="Короткий или длинный отдых"
          >
            <Moon size={14} />
            Отдых
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={handleQuickPrint}
            title="Печать A4 / Сохранить в PDF"
          >
            <Printer size={14} />
            PDF
          </button>

          <button
            type="button"
            className={`sheet-save-pill ${saveStatus === 'error' ? 'is-error' : saveStatus === 'saved' ? 'is-saved' : ''}`}
            onClick={() => void flushSave()}
            title="Сохранить сейчас"
          >
            {saveStatus === 'saving' ? <Loader2 size={12} /> : <Check size={12} />}
            <span>{saveLabel}</span>
          </button>
        </div>
      </div>

      {/* Party Summary Strip when player has summary-only visibility for party members */}
      {summaryOnlySheets.length > 0 && (
        <div className="card no-print" style={{ padding: '8px 12px', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <span className="sheet-muted" style={{ fontWeight: 700 }}>Сводка партии:</span>
          {summaryOnlySheets.map((s) => (
            <span key={s.id} className="badge">
              {s.summary.name} ({s.summary.level} ур.) — ХП {s.summary.hpCurrent}/{s.summary.hpMax}, КД {s.summary.ac}
            </span>
          ))}
        </div>
      )}

      {/* Sheet Body */}
      {viewMode === 'classic' ? (
        <ClassicSheetView
          char={char}
          derived={derived}
          avatarUrl={avatarUrl}
          editable={editable}
          isDm={isDm}
          spellIndex={spellIndex}
          resolvedSpells={resolvedSpells}
          updateChar={updateChar}
          onOpenModal={setModal}
          onUploadPortrait={(f) => void uploadPortrait(f)}
          onRoll={(formula, label) => void rollFormula(formula, label)}
        />
      ) : (
        <InteractiveSheetView
          char={char}
          derived={derived}
          avatarUrl={avatarUrl}
          editable={editable}
          isDm={isDm}
          spellIndex={spellIndex}
          resolvedSpells={resolvedSpells}
          updateChar={updateChar}
          onOpenModal={setModal}
          onUploadPortrait={(f) => void uploadPortrait(f)}
          onRoll={(formula, label) => void rollFormula(formula, label)}
        />
      )}

      {/* Modals */}
      <SheetModals
        modal={modal}
        onClose={() => setModal(null)}
        char={char}
        derived={derived}
        editable={editable}
        spellIndex={spellIndex}
        updateChar={updateChar}
        onImportJson={importLssFromJson}
        onExportJson={exportCurrentJson}
        onRoll={(formula, label) => void rollFormula(formula, label)}
      />

      <PartySheetsManagerModal
        open={partyModalOpen}
        onClose={() => setPartyModalOpen(false)}
        onSelectSheet={(id) => setSelectedSheetId(id)}
      />
    </div>
  );
}
