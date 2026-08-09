# Theming and i18n

This infrastructure supports `light`, `dark`, and `system` themes plus Turkish (`tr`) and English (`en`). Existing mobile screens may still import the legacy `colors` object; it intentionally remains the light palette so migration can be gradual.

## Mobile

New or migrated components read semantic tokens from the provider:

```tsx
const { colors, preference, setPreference } = useTheme();
const styles = useMemo(() => createStyles(colors), [colors]);

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    screen: { backgroundColor: colors.background },
    card: { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.border },
    title: { color: colors.textPrimary },
  });
}
```

Do not add new raw hex values for structural UI. Add a semantic token to both `lightColors` and `darkColors` in `apps/mobile/src/constants/theme.ts`. Theme and locale preferences are persisted with SecureStore. The mobile business settings screen is the reference implementation.

Translations live in `apps/mobile/src/i18n/resources.ts`. Add the same key to both locales and use a namespace:

```tsx
const { t } = useTranslation('package');
return <Text>{t('purchase.title')}</Text>;
```

Use `formatCurrency`, `formatDateTime`, or `getDateFnsLocale` from `@/i18n`; never import the Turkish date-fns locale directly in new UI.

## Web

Tailwind colors are backed by semantic CSS variables. Prefer `bg-surface`, `bg-surface-card`, `text-ink`, `text-ink-mid`, `border-border`, `text-danger`, and `text-primary`. Avoid `bg-white` for a theme-aware surface.

```tsx
const { t } = useTranslation('package');
return <section className="border border-border bg-surface-card text-ink">{t('purchase.title')}</section>;
```

Resources live in `apps/web/src/i18n/resources.ts`. `i18next` + `react-i18next` was chosen because namespace-based incremental migration works in both React/Next client components and Expo, without requiring a locale-prefixed URL migration for all existing routes. Server metadata can remain static until its separate translation task.

Theme and locale are applied by an inline bootstrap before first paint, then managed by `PreferencesProvider`; this prevents a light-theme flash. Use `usePreferences()` to read or update either setting. `PreferenceControls` in the header and the `/hakkimizda` page are the reference UI.

For dates and money use `formatCurrency`, `formatDateTime`, and `getDateFnsLocale` from `@/i18n`. Translation namespaces begin with `common`, `business`, `appointment`, and `package`; keep feature-specific keys in their matching namespace.
