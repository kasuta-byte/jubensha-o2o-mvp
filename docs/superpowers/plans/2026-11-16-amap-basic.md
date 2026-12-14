# 安卓高德地图实施计划

Goal: 完成用户选定的安卓定位、门店选点与地图导航。

Architecture: 客户端地图适配器隔离平台差异，原生地图选点页只返回 GCJ-02 坐标。商家位置经鉴权接口入库，地图查看使用服务端门店坐标。

- [x] 后端新增门店坐标类型、持久化映射、增量迁移与所属商家写入接口；测试坐标范围、归属与原子失败。
- [x] 前端独立地图适配器与原生选点页；测试取消、拒绝权限、位置校验和平台分支。
- [x] 集成门店详情、商家设置、资料城市定位；配置用户 Android Key 与原生模块，执行类型检查、回归与资源构建。
- [x] 云端备份与增量部署，核对业务数据；新原生 SDK 云打包、签名验证并交付，记录真机验收边界。

交付记录：[安卓高德地图接入与测试说明](../../amap-basic-release-2026-11-16.md)。真机 GPS、权限和导航验收未执行，已单独列出，不作为自动化通过项。

接口契约：POST /api/workbench/merchant/store-location，JSON 为 operatorUserId、storeId、latitude、longitude、address、city；坐标为一对合法有限数字，city/address 不能为空。StoreDetail 读取 latitude、longitude，历史数据为空。API 不接收目标用户定位，不更新个人常用城市。
