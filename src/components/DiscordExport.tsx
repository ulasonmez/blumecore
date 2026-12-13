'use client';

import { useEffect, useRef, useState } from 'react';
import { Copy, Download, X, ChevronDown, ChevronUp } from 'lucide-react';
import { deleteField, doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
    buildSelectedDiscordExport,
    defaultDiscordSelection,
    hasDiscordId,
    isDiscordExportExcluded,
    type DiscordContact,
    type DiscordExportCategory,
} from '@/lib/discord-contacts';
import styles from './DiscordContacts.module.css';

interface DiscordExportProps {
    contacts: DiscordContact[];
    categories?: DiscordExportCategory[];
    categoryLabel?: string;
}

export default function DiscordExport({ contacts, categories, categoryLabel }: DiscordExportProps) {
    const [open, setOpen] = useState(false);
    return <>
        <button type="button" className={styles.exportButton} onClick={() => setOpen(true)}>
            <Download size={14} /> Export
        </button>
        {open && <ExportDialog contacts={contacts} categories={categories} categoryLabel={categoryLabel} onClose={() => setOpen(false)} />}
    </>;
}

function ExportDialog({ contacts, categories, categoryLabel = 'Kategorileri seç', onClose }: DiscordExportProps & { onClose: () => void }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const textarea = useRef<HTMLTextAreaElement>(null);
    const [message, setMessage] = useState('');
    const allContacts = categories ? categories.flatMap(category => category.contacts) : contacts;
    // Kalıcı hariç tutulanlar (`discordExportExcluded`) hiçbir zaman otomatik işaretlenmez.
    const [selectedIds, setSelectedIds] = useState(() => defaultDiscordSelection(allContacts));
    const [expandedNames, setExpandedNames] = useState<string[]>([]);
    const [savingExclusionId, setSavingExclusionId] = useState<string | null>(null);
    const excludedCount = new Set(allContacts.filter(contact => hasDiscordId(contact) && isDiscordExportExcluded(contact)).map(contact => contact.id)).size;
    const content = buildSelectedDiscordExport(allContacts, selectedIds);
    function updateSelection(ids: string[]) {
        setSelectedIds([...new Set(ids)]);
        setMessage('');
    }
    const count = content ? content.split('\n').length : 0;
    useEffect(() => { dialog.current?.showModal(); }, []);

    async function toggleExclusion(contact: DiscordContact) {
        const exclude = !isDiscordExportExcluded(contact);
        setSavingExclusionId(contact.id);
        setMessage('');
        try {
            await updateDoc(doc(db, 'youtubers', contact.id), { discordExportExcluded: exclude ? true : deleteField() });
            if (exclude) setSelectedIds(ids => ids.filter(id => id !== contact.id));
        } catch {
            setMessage('Gönderme listesi kaydedilemedi. Lütfen tekrar deneyin.');
        } finally {
            setSavingExclusionId(null);
        }
    }

    async function copy() {
        try {
            await navigator.clipboard.writeText(content);
            setMessage('Kopyalandı.');
        } catch {
            textarea.current?.focus();
            textarea.current?.select();
            setMessage('Panoya erişilemedi. Seçili metni elle kopyalayabilirsiniz.');
        }
    }

    return (
        <dialog ref={dialog} className={styles.dialog} aria-labelledby="discord-export-title" onCancel={onClose}
            onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
            <div className={styles.dialogContent}>
                <div className={styles.dialogHeader}>
                    <h2 id="discord-export-title">Discord Export</h2>
                    <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Kapat"><X size={22} /></button>
                </div>
                <div className={styles.dialogBody}>
                {categories && (
                    <fieldset className={styles.categoryFieldset}>
                        <legend>{categoryLabel}</legend>
                        <div className={styles.selectionActions}>
                            <button type="button" onClick={() => updateSelection(defaultDiscordSelection(allContacts))}>Tümünü seç</button>
                            <button type="button" onClick={() => updateSelection([])}>Seçimi temizle</button>
                        </div>
                        <div className={styles.categoryList}>
                            {categories.map((category, index) => {
                                const categoryContacts = [...new Map(category.contacts.map(contact => [contact.id, contact])).values()];
                                const withDiscord = categoryContacts.filter(hasDiscordId);
                                // Ülke kutusu kalıcı hariç tutulanları işaretlemez; kaldırırken herkesi kaldırır.
                                const bulk = withDiscord.filter(contact => !isDiscordExportExcluded(contact));
                                const selectedCount = withDiscord.filter(contact => selectedIds.includes(contact.id)).length;
                                const categoryExcluded = withDiscord.length - bulk.length;
                                const allBulkSelected = bulk.length > 0 && bulk.every(contact => selectedIds.includes(contact.id));
                                const expanded = expandedNames.includes(category.name);
                                return (
                                    <div key={category.name} className={styles.categoryGroup}>
                                        <div className={styles.categoryHeader}>
                                            <SelectionCheckbox label={`${category.name}: tüm kişileri seç`} checked={allBulkSelected}
                                                mixed={selectedCount > 0 && !allBulkSelected} disabled={withDiscord.length === 0}
                                                onChange={checked => updateSelection(checked
                                                    ? [...selectedIds, ...bulk.map(contact => contact.id)]
                                                    : selectedIds.filter(id => !withDiscord.some(contact => contact.id === id)))} />
                                            <button type="button" className={styles.expandCategory} aria-expanded={expanded} aria-controls={`discord-category-${index}`}
                                                onClick={() => setExpandedNames(expanded ? expandedNames.filter(name => name !== category.name) : [...expandedNames, category.name])}>
                                                <span>{category.name}<small>{selectedCount} / {withDiscord.length} seçili{categoryExcluded > 0 ? ` · ${categoryExcluded} gönderilmeyecek` : ''}</small></span>
                                                {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                            </button>
                                        </div>
                                        {expanded && <div id={`discord-category-${index}`} className={styles.contactList}>
                                            {categoryContacts.map(contact => {
                                                const excluded = isDiscordExportExcluded(contact);
                                                return <div key={contact.id} className={styles.contactRow}>
                                                    <label className={styles.contactOption}>
                                                        <input type="checkbox" className={styles.checkbox} disabled={!hasDiscordId(contact)}
                                                            checked={hasDiscordId(contact) && selectedIds.includes(contact.id)}
                                                            onChange={event => updateSelection(event.target.checked ? [...selectedIds, contact.id] : selectedIds.filter(id => id !== contact.id))} />
                                                        <span>
                                                            {contact.name}
                                                            {excluded && <em className={styles.excludedTag}>Gönderilmeyecek</em>}
                                                            <small>{contact.discordId || 'Discord ID eklenmedi'}</small>
                                                        </span>
                                                    </label>
                                                    {hasDiscordId(contact) && <button type="button" className={excluded ? styles.exclusionButtonActive : styles.exclusionButton}
                                                        onClick={() => { void toggleExclusion(contact); }} disabled={savingExclusionId !== null}
                                                        title={excluded ? 'Kalıcı gönderme listesinden çıkar' : 'Kalıcı gönderme listesine ekle: export açıldığında hep işaretsiz gelir'}>
                                                        {savingExclusionId === contact.id ? '…' : excluded ? 'Listeden çıkar' : 'Gönderme'}
                                                    </button>}
                                                </div>;
                                            })}
                                            {categoryContacts.length === 0 && <p className={styles.hint}>Bu kategoride YouTuber yok.</p>}
                                        </div>}
                                    </div>
                                );
                            })}
                        </div>
                        {categories.length === 0 && <p className={styles.hint}>Gösterilecek kategori yok.</p>}
                    </fieldset>
                )}
                <p className={styles.hint}>{categories ? 'Seçili kişilerde ve mevcut aramada' : 'Mevcut arama ve filtrelerde'} Discord ID’si bulunan {count} YouTuber. Her kişi bir kez listelenir.{excludedCount > 0 ? ` Kalıcı gönderme listesindeki ${excludedCount} kişi ${categories ? 'işaretsiz gelir' : 'listeye alınmadı'}.` : ''}</p>
                <textarea ref={textarea} aria-label="Kopyalanabilir Discord listesi" readOnly value={content}
                    placeholder={categories && selectedIds.length === 0 ? "Metni oluşturmak için bir YouTuber seçin." : "Bu listede Discord ID’si eklenmiş YouTuber yok."} className={styles.exportText} />
                </div>
                <div className={styles.exportFooter}>
                    <span role="status" className={styles.hint}>{message}</span>
                    <button type="button" className="btn-primary" onClick={copy} disabled={!content}><Copy size={16} /> Kopyala</button>
                </div>
            </div>
        </dialog>
    );
}

function SelectionCheckbox({ label, checked, mixed, disabled, onChange }: {
    label: string; checked: boolean; mixed: boolean; disabled: boolean; onChange: (checked: boolean) => void;
}) {
    const input = useRef<HTMLInputElement>(null);
    useEffect(() => { if (input.current) input.current.indeterminate = mixed; }, [mixed]);
    return <label className={styles.categoryToggle}><input ref={input} type="checkbox" className={styles.checkbox} aria-label={label}
        checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} /></label>;
}
