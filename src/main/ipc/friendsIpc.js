'use strict';

const { CHANNELS } = require('../../shared/channels');
const friendsService = require('../friends/friendsService');
const gameService = require('../minecraft/gameService');
const settingsService = require('../settings/settingsService');
const { syncModsWithFriend } = require('../friends/modSyncService');

function registerFriendsHandlers(handle) {
  handle(CHANNELS.friends.get, () => friendsService.refresh());
  handle(CHANNELS.friends.add, (_event, name) => friendsService.addFriend(name));
  handle(CHANNELS.friends.remove, (_event, name) => friendsService.removeFriend(name));
  handle(CHANNELS.friends.callSignal, (_event, to, type, data) => friendsService.sendCallSignal(to, type, data));
  handle(CHANNELS.friends.callPoll, () => friendsService.pollCallSignals());

  handle(CHANNELS.friends.join, async (_event, name) => {
    const joinAddress = friendsService.getJoinAddress(name);
    const meta = friendsService.getFriendMeta(name);
    const settings = await settingsService.getSettings();
    let syncInfo = { downloaded: 0, disabled: 0 };
    if (meta?.mods?.length > 0) {
      syncInfo = await syncModsWithFriend(settings, meta.mods);
    }
    await gameService.play(null, { joinAddress });
    return syncInfo;
  });
}

module.exports = { registerFriendsHandlers };
