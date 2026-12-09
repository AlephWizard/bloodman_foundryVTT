// Right click on the token of someone else's character: a small menu with "Échanger" and/or
// "Fouiller" (token-menu.mjs). Foundry ignores a right click on a token the player does not own (no
// token HUD for them): the token class lets it through for such a token, and only to open the
// menu. A double right click still targets the token and closes the menu.
export function installTokenMenuClass({
  getConfig = () => globalThis.CONFIG,
  getCurrentUser = () => globalThis.game?.user,
  canOpenMenu = () => false,
  openMenu = () => {},
  closeMenu = () => {}
} = {}) {
  const config = getConfig();
  const BaseToken = config?.Token?.objectClass;
  if (typeof BaseToken !== "function") return false;
  if (BaseToken.isBloodmanTokenMenu) return true;

  class BloodmanMenuToken extends BaseToken {
    static isBloodmanTokenMenu = true;

    isMenuRightClick(user) {
      if (!user || user !== getCurrentUser()) return false;
      if (this.document?.isOwner) return false;
      if (!this.layer?.active) return false;
      return Boolean(canOpenMenu(this));
    }

    _canHUD(user, event) {
      return super._canHUD(user, event) || this.isMenuRightClick(user);
    }

    _onClickRight(event) {
      if (this.isMenuRightClick(getCurrentUser())) {
        event?.stopPropagation?.();
        openMenu(this, event);
        return;
      }
      super._onClickRight(event);
    }

    _onClickRight2(event) {
      closeMenu();
      return super._onClickRight2(event);
    }
  }

  config.Token.objectClass = BloodmanMenuToken;
  return true;
}
