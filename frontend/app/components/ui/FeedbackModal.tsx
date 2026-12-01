"use client";

import {
  AlertTriangle,
  Bug,
  Lightbulb,
  Loader2,
  Send,
  Star,
  X,
} from "lucide-react";
import React, { useEffect, useState } from "react";
import posthog from "posthog-js";
import { supabase } from "../../lib/supabase";

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  exerciseId?: number | string;
  exerciseTitle?: string;
  onlyDifficulty?: boolean;
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  isOpen,
  onClose,
  exerciseId,
  exerciseTitle,
  onlyDifficulty = false, // Par défaut c'est faux (mode normal)
}) => {
  // On initialise la catégorie selon le mode
  const [category, setCategory] = useState(
    onlyDifficulty ? "difficulty" : "content_error",
  );
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [difficultyRating, setDifficultyRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);

  // Reset quand la modale s'ouvre ou que le mode change
  useEffect(() => {
    if (isOpen) {
      setCategory(onlyDifficulty ? "difficulty" : "content_error");
      setMessage("");
      setDifficultyRating(0);
    }
  }, [isOpen, onlyDifficulty]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Le message est optionnel en mode difficulté seule si on veut juste les étoiles ?
    // Ici je le garde obligatoire (!message.trim()) mais vous pouvez l'enlever pour la difficulté.
    if (!message.trim() && category !== "difficulty") return;
    if (category === "difficulty" && difficultyRating === 0) return;

    setIsSubmitting(true);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      // Les utilisateurs anonymes (mode invité) n'ont pas de profil → on n'enregistre pas leur UUID
      const isAnonymous = (user as any)?.is_anonymous === true;
      const userId = user && !isAnonymous ? user.id : null;

      const { error } = await supabase.from("feedbacks").insert({
        exercise_id: exerciseId ? Number(exerciseId) : null,
        user_id: userId,
        category,
        message,
        difficulty_rating: category === "difficulty" ? difficultyRating : null,
      });

      if (error) throw error;

      posthog.capture("feedback_submitted", {
        category,
        has_exercise_context: Boolean(exerciseId),
        ...(category === "difficulty" ? { difficulty_rating: difficultyRating } : {}),
      });
      setIsSent(true);
      setTimeout(() => {
        setIsSent(false);
        setMessage("");
        onClose();
      }, 2000);
    } catch (err) {
      console.error("Erreur feedback:", err);
      alert("Erreur lors de l'envoi du feedback.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSent) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
        <div className="bg-white rounded-2xl p-8 max-w-sm w-full text-center shadow-2xl transform scale-100">
          <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-4">
            <Send className="w-8 h-8" />
          </div>
          <h3 className="text-xl font-bold text-slate-800 mb-2">Merci !</h3>
          <p className="text-slate-500">Votre retour a bien été envoyé.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-slate-100 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
          <div>
            <h3 className="text-lg font-bold text-slate-800">
              {onlyDifficulty
                ? "Comment avez-vous trouvé cet exercice ?"
                : "Donnez nous votre avis !"}
            </h3>
            {exerciseTitle && (
              <p className="text-xs text-slate-500 truncate max-w-[200px]">
                Sur : {exerciseTitle}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-400 hover:text-slate-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* 1. Choix Catégorie : CACHÉ si onlyDifficulty est true */}
          {!onlyDifficulty && (
            <div
              className={`grid gap-2 ${exerciseId ? "grid-cols-4" : "grid-cols-2"}`}
            >
              {exerciseId && (
                <button
                  type="button"
                  onClick={() => setCategory("content_error")}
                  className={`flex flex-col items-center gap-1 p-3 rounded-xl border text-xs font-medium transition-all
                    ${
                      category === "content_error"
                        ? "bg-red-50 border-red-200 text-red-600"
                        : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                    }`}
                >
                  <AlertTriangle className="w-5 h-5 mb-1" />
                  Erreur
                </button>
              )}
              <button
                type="button"
                onClick={() => setCategory("suggestion")}
                className={`flex flex-col items-center gap-1 p-3 rounded-xl border text-xs font-medium transition-all
                  ${
                    category === "suggestion"
                      ? "bg-amber-50 border-amber-200 text-amber-600"
                      : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                  }`}
              >
                <Lightbulb className="w-5 h-5 mb-1" />
                Idée
              </button>
              <button
                type="button"
                onClick={() => setCategory("other")}
                className={`flex flex-col items-center gap-1 p-3 rounded-xl border text-xs font-medium transition-all
                  ${
                    category === "other"
                      ? "bg-blue-50 border-blue-200 text-blue-600"
                      : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                  }`}
              >
                <Bug className="w-5 h-5 mb-1" />
                Bug
              </button>
              {exerciseId && (
                <button
                  type="button"
                  onClick={() => setCategory("difficulty")}
                  className={`flex flex-col items-center gap-1 p-3 rounded-xl border text-xs font-medium transition-all
                    ${
                      category === "difficulty"
                        ? "bg-purple-50 border-purple-200 text-purple-600"
                        : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                    }`}
                >
                  <Star className="w-5 h-5 mb-1" />
                  Difficulté
                </button>
              )}
            </div>
          )}

          {/* 2. Sélecteur d'étoiles (S'affiche si category == difficulty) */}
          {category === "difficulty" && (
            <div className="bg-purple-50/50 rounded-xl p-4 border border-purple-100 animate-in slide-in-from-top-2">
              <p className="text-sm text-purple-700 font-medium mb-3 text-center">
                Notez la difficulté
              </p>
              <div className="flex justify-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setDifficultyRating(star)}
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    className="p-1 transition-transform hover:scale-110 focus:outline-none"
                  >
                    <Star
                      className={`w-8 h-8 transition-colors ${
                        star <= (hoverRating || difficultyRating)
                          ? "fill-purple-500 text-purple-500"
                          : "text-purple-200"
                      }`}
                    />
                  </button>
                ))}
              </div>
              <div className="flex justify-between text-xs text-purple-400 mt-2 px-2">
                <span>Très Facile</span>
                <span>Impossible</span>
              </div>
            </div>
          )}

          {/* 3. Message */}
          <div>
            <textarea
              className="bg-white w-full h-32 p-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 outline-none resize-none text-sm text-slate-700 placeholder:text-slate-400"
              placeholder={
                category === "difficulty"
                  ? "Un commentaire sur la difficulté ? (Optionnel)"
                  : "Dites-nous tout..."
              }
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              // Message obligatoire SAUF pour difficulté
              required={category !== "difficulty"}
            />
          </div>

          {/* Footer Actions */}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 rounded-lg transition-colors"
            >
              Passer
            </button>
            <button
              type="submit"
              disabled={
                isSubmitting ||
                (category === "difficulty" && difficultyRating === 0) || // Doit noter étoiles
                (category !== "difficulty" && !message.trim()) // Doit mettre message
              }
              className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg shadow-sm shadow-indigo-200 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Envoi...
                </>
              ) : (
                <>
                  Envoyer
                  <Send className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};