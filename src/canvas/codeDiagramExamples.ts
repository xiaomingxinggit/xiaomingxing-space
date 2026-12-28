import type { DiagramKind } from './codeDiagramParser'

export const examples: Record<DiagramKind, { title: string; code: string }[]> = {
  mermaid: [
    { title: '流程图', code: `flowchart TD
  A([收到订单]) --> B{库存充足？}
  B -->|是| C[打包发货]
  B -->|否| D[补充库存]
  D -.-> B` },
    { title: '时序图', code: `sequenceDiagram
  actor A as 读者
  participant B as 图书馆
  participant C as 书目库
  A->>B: 查找图书
  B->>C: 检索书名
  C-->>B: 返回馆藏
  B-->>A: 显示位置` },
    { title: '思维导图', code: `mindmap
  root((周末出游))
    目的地
      城市公园
      郊野山林
    行前准备
      确认天气
      预订车票` },
    { title: '饼图', code: `pie showData title 工作日时间分配（小时）
  "创作" : 4
  "讨论" : 2
  "学习" : 1.5
  "整理" : 0.5` },
    { title: '时间线图', code: `timeline
  title 社区花园计划
  section 筹备
    三月 : 征集想法 : 确认场地
    四月 : 设计花坛
  section 实施
    五月 : 播种
        : 安装浇水设备
    六月 : 邀请邻居参观` },
    { title: '类图', code: `classDiagram
  class Book {
    +String title
    +borrow()
  }
  class Library {
    +String name
    +search()
  }
  Library "1" o-- "*" Book : 馆藏` },
    { title: 'ER 图', code: `erDiagram
  direction LR
  READER ||--o{ LOAN : 借阅
  BOOK ||--o{ LOAN : 记录
  READER[读者] {
    int id PK
    string name
  }
  LOAN[借阅记录] {
    int id PK
    int reader_id FK
    int book_id FK
    date due_date
  }
  BOOK[图书] {
    int id PK
    string title
  }` },
    { title: '状态图', code: `stateDiagram-v2
  [*] --> 草稿
  草稿 --> 已发布 : 发布
  已发布 --> 草稿 : 撤回
  已发布 --> [*] : 归档` },
    { title: '甘特图', code: `gantt
  title 展览筹备计划
  dateFormat YYYY-MM-DD
  axisFormat %m/%d
  section 策划
    确定主题 :done, theme, 2026-05-06, 2d
    征集作品 :active, collect, after theme, 4d
  section 布展
    设计展台 :design, 2026-05-09, 3d
    现场布置 :crit, install, after collect design, 2d
    开幕 :milestone, after install, 0d` },
  ],
  plantuml: [
    { title: '活动图', code: `@startuml
start
:确认行程;
if (下雨吗？) then (是)
  :参观博物馆;
else (否)
  :去公园野餐;
endif
stop
@enduml` },
    { title: '时序图', code: `@startuml
actor "顾客" as A
participant "咖啡师" as B
A -> B : 点一杯拿铁
B -> B : 制作咖啡
B --> A : 请取餐
@enduml` },
    { title: '流程图', code: `@startuml
(*) --> "提交稿件"
if "通过审核？" then
  -->[是] "排版"
else
  -->[否] "退回修改"
endif
--> (*)
@enduml` },
    { title: '类图', code: `@startuml
class Order {
  +id: int
  +pay()
}
class Item {
  +name: String
  +price: int
}
Order "1" *-- "*" Item : 包含
@enduml` },
    { title: '思维导图', code: `@startmindmap
* 读书会
** 会前
*** 选书
*** 邀请成员
** 活动
*** 主题分享
*** 小组讨论
@endmindmap` },
    { title: 'ER 图', code: `@startuml
left to right direction
entity "顾客" as Customer {
  * id : int <<PK>>
  --
  * name : varchar
}
entity "预约" as Booking {
  * id : int <<PK>>
  --
  * customer_id : int <<FK>>
  * date : date
}
Customer ||--o{ Booking : 创建
@enduml` },
    { title: '组件图', code: `@startuml
left to right direction
[阅读器] as Reader
package "本地服务" {
  component "书目检索" as Search
  component "阅读进度" as Progress
}
database "书库" as Store
Reader --> Search : 查书
Reader --> Progress : 同步
Search ..> Store
Progress ..> Store
@enduml` },
    { title: '用例图', code: `@startuml
left to right direction
actor "读者" as Reader
rectangle "图书馆" {
  usecase "借书" as Borrow
  usecase "还书" as Return
}
Reader --> Borrow
Reader --> Return
@enduml` },
  ],
}
