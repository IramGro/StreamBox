// STREAMBOX - Netflix/Zora-style Profile Selector & Manager Modal

import React, { useEffect, useState } from 'react';
import {
  getProfiles,
  saveProfiles,
  getActiveProfile,
  setActiveProfile,
  UserProfile,
} from '../../services/profiles';
import { getParentalConfig, saveParentalConfig } from '../../services/parental';
import { CloseIcon, LockIcon } from '../ui/Icons';

const PROFILE_COLORS = ['#e50914', '#2563eb', '#16a34a', '#9333ea', '#ea580c', '#0891b2'];

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ProfileModal({ isOpen, onClose }: ProfileModalProps) {
  const [profiles, setProfiles] = useState<UserProfile[]>(() => getProfiles());
  const [active, setActive] = useState<UserProfile>(() => getActiveProfile());
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setProfiles(getProfiles());
      setActive(getActiveProfile());
    }
  }, [isOpen]);
  const [newName, setNewName] = useState('');
  const [newPin, setNewPin] = useState('');
  const [newIsKids, setNewIsKids] = useState(false);
  const [newColor, setNewColor] = useState(PROFILE_COLORS[1]);

  if (!isOpen) return null;

  const handleSelectProfile = (profile: UserProfile) => {
    if (profile.pin && profile.id !== active.id) {
      const entered = window.prompt(`Ingresa el PIN de 4 dígitos para "${profile.name}":`);
      if (entered !== profile.pin) {
        if (entered !== null) alert('PIN incorrecto');
        return;
      }
    }

    setActiveProfile(profile.id);
    setActive(profile);

    // Sync kids mode with parental control
    const parental = getParentalConfig();
    if (profile.isKids && !parental.hideAdult) {
      saveParentalConfig({ ...parental, hideAdult: true });
    }

    onClose();
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) return;
    const cleanPin = newPin.trim();
    if (cleanPin && !/^\d{4}$/.test(cleanPin)) {
      alert('El PIN debe ser de 4 números.');
      return;
    }

    const created: UserProfile = {
      id: `profile_${Date.now()}`,
      name: cleanName,
      avatar: cleanName.charAt(0).toUpperCase(),
      color: newColor,
      pin: cleanPin || undefined,
      isKids: newIsKids,
    };

    const next = [...profiles, created];
    saveProfiles(next);
    setProfiles(next);
    setCreating(false);
    setNewName('');
    setNewPin('');
    setNewIsKids(false);
  };

  const handleDelete = (id: string) => {
    if (profiles.length <= 1) return;
    if (!confirm('¿Eliminar este perfil?')) return;
    const next = profiles.filter((p) => p.id !== id);
    saveProfiles(next);
    setProfiles(next);
    if (active.id === id) {
      setActiveProfile(next[0].id);
      setActive(next[0]);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Perfiles">
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header className="modal-header">
          <h2 className="modal-title">{creating ? 'Nuevo perfil' : '¿Quién está viendo?'}</h2>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Cerrar">
            <CloseIcon size={18} />
          </button>
        </header>

        {!creating ? (
          <div className="profile-modal-body">
            <div className="profile-grid">
              {profiles.map((profile) => {
                const isCurrent = profile.id === active.id;
                return (
                  <div key={profile.id} className={`profile-card${isCurrent ? ' is-active' : ''}`}>
                    <button
                      type="button"
                      className="profile-card-btn"
                      onClick={() => handleSelectProfile(profile)}
                    >
                      <span className="profile-avatar" style={{ background: profile.color }}>
                        {profile.avatar}
                      </span>
                      <span className="profile-name">
                        {profile.name}
                        {profile.pin && <LockIcon size={12} />}
                      </span>
                      {profile.isKids && <span className="profile-tag">Niños</span>}
                    </button>
                    {profiles.length > 1 && (
                      <button
                        type="button"
                        className="profile-delete-btn"
                        onClick={() => handleDelete(profile.id)}
                        aria-label={`Eliminar ${profile.name}`}
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                className="profile-add-card"
                onClick={() => setCreating(true)}
              >
                <span className="profile-avatar profile-avatar--add">+</span>
                <span className="profile-name">Agregar perfil</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreate} className="provider-form">
            <div className="form-field">
              <label className="form-label">Nombre del perfil *</label>
              <input
                type="text"
                className="form-input"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
                placeholder="Ej: Familia, Niños, Invitado..."
              />
            </div>

            <div className="form-field">
              <label className="form-label">Color</label>
              <div className="provider-type-pills">
                {PROFILE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewColor(c)}
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      background: c,
                      border: newColor === c ? '3px solid #fff' : '2px solid transparent',
                    }}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">PIN de 4 dígitos (opcional)</label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                className="form-input"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Ej: 1234"
              />
            </div>

            <label className="settings-toggle-row">
              <div className="settings-toggle-info">
                <span className="settings-toggle-label">Perfil para niños</span>
                <span className="settings-toggle-desc">Activa el filtro parental automáticamente</span>
              </div>
              <input
                type="checkbox"
                className="settings-toggle-input"
                checked={newIsKids}
                onChange={(e) => setNewIsKids(e.target.checked)}
              />
            </label>

            <div className="form-actions">
              <button type="button" className="btn-ghost" onClick={() => setCreating(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn-primary">
                Crear perfil
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default ProfileModal;
