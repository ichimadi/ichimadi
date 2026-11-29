from pydantic import BaseModel, ConfigDict, Field


class EventStats(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={"examples": [{"participants": 12, "stamped_users": 9, "stamps": 31}]}
    )
    participants: int = Field(description="집계 대상 계정 수 (role이 judge·spare)")
    stamped_users: int = Field(description="도장을 하나라도 받은 계정 수")
    stamps: int = Field(description="받은 도장 수의 합")


class PhraseStat(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [{"phrase_id": "q1", "set_code": "hackathon", "understood_count": 7}]
        }
    )
    phrase_id: str
    set_code: str
    understood_count: int = Field(
        description="이 한마디가 통했다(도장을 받았다)는 계정 수. 「n명이 통했어요」의 n"
    )


class StatsResponse(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "event": {"participants": 12, "stamped_users": 9, "stamps": 31},
                    "phrases": [
                        {"phrase_id": "q1", "set_code": "hackathon", "understood_count": 7},
                        {"phrase_id": "q2", "set_code": "hackathon", "understood_count": 0},
                    ],
                }
            ]
        }
    )
    event: EventStats
    phrases: list[PhraseStat]
