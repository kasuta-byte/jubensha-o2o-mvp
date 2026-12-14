const fs = require("node:fs");
const path = require("node:path");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const index = read("src/pages/community/index.vue");
const detail = read("src/pages/community/detail.vue");
const create = read("src/pages/community/create.vue");

if (!/同城组局/.test(index)) throw new Error("community feed channel missing");
if (!/剧本讨论/.test(index)) throw new Error("community script channel missing");
if (!/onPullDownRefresh\(refreshFeed\)/.test(index)) throw new Error("community page refresh missing");
if (!/onReachBottom\(loadMore\)/.test(index)) throw new Error("community page pagination missing");
if (!/retryLoad/.test(index)) throw new Error("community retry missing");
if (!/^\s*loadError\.value = "";\s*$/m.test(index)) throw new Error("community retry state reset missing");
if (!/keyword/.test(index) || !/clearKeyword/.test(index)) throw new Error("community keyword search missing");
if (!/keyword\.value\.trim/.test(index)) throw new Error("community keyword search should ignore blank input");
if (!/community-search-context/.test(index)) throw new Error("community should show active keyword context");
if (!/hasKeywordSearch/.test(index)) throw new Error("community should only show keyword context for active filters");
if (!/spoilerLevel/.test(create)) throw new Error("community spoiler control missing");
if (!/removeImage/.test(create) || !/publishing/.test(create)) throw new Error("community publish guard missing");
if (!/COMMUNITY_DRAFT_PREFIX/.test(create)) throw new Error("community create should persist a local draft");
if (!/restoreDraft/.test(create) || !/clearDraft/.test(create)) throw new Error("community draft should restore and clear safely");
if (!/watch\(/.test(create)) throw new Error("community draft should save form changes");
if (!/draftRecoveryNotice/.test(create) || !/notifyDraftRecovery/.test(create)) throw new Error("community publish errors should confirm draft preservation");
if (!/draft-recovery-notice/.test(create)) throw new Error("community publish form should show draft preservation feedback");
if (!/:(?::v-)?deep\(\.uni-input-input\)/.test(create) || !/min-height:\s*72rpx/.test(create)) throw new Error("community publish inputs must give H5 native inputs a usable height");
if (!/toggleLike/.test(detail)) throw new Error("community detail interactions missing");
if (!/exploreTopic/.test(detail)) throw new Error("community post topics should open topic discovery");
if (!/@click="exploreTopic\(topic\)"/.test(detail)) throw new Error("community topic chips should be interactive");
if (!/sendingComment/.test(detail)) throw new Error("community comment guard missing");
if (!/favorites/.test(read("src/pages/community/favorites.vue"))) throw new Error("community favorites page missing");
if (!/pages\/profile\/public/.test(detail)) throw new Error("community author should link to public profile");

console.log("community ui smoke check passed");
