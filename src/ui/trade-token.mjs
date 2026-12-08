// Right click on the token of another player's character: a small menu with "Échanger"
// (trade-token-menu.mjs, opened by trade-window.mjs). Foundry ignores a right click on a token the
// player does not own (no token HUD for them): the token class lets it through for such a token,
// and only for the trade. A double right click still targets the token and closes the menu.
export function installTradeTokenClass({
  getConfig = () => globalThis.CONFIG,
  getCurrentUser = () => globalThis.game?.user,
  canTradeWithToken = () => false,
  openTradeMenu = () => {},
  closeTradeMenu = () => {}
} = {}) {
  const config = getConfig();
  const BaseToken = config?.Token?.objectClass;
  if (typeof BaseToken !== "function") return false;
  if (BaseToken.isBloodmanTradeToken) return true;

  class BloodmanTradeToken extends BaseToken {
    static isBloodmanTradeToken = true;

    isTradeRightClick(user) {
      if (!user || user !== getCurrentUser()) return false;
      if (this.document?.isOwner) return false;
      if (!this.layer?.active) return false;
      return Boolean(canTradeWithToken(this));
    }

    _canHUD(user, event) {
      return super._canHUD(user, event) || this.isTradeRightClick(user);
    }

    _onClickRight(event) {
      if (this.isTradeRightClick(getCurrentUser())) {
        event?.stopPropagation?.();
        openTradeMenu(this, event);
        return;
      }
      super._onClickRight(event);
    }

    _onClickRight2(event) {
      closeTradeMenu();
      return super._onClickRight2(event);
    }
  }

  config.Token.objectClass = BloodmanTradeToken;
  return true;
}
